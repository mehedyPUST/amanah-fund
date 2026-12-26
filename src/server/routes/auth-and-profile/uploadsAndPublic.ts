import type { Router } from 'express';

import {
  IDENTITY_DOC_CATEGORIES,
  authRateLimiter,
  buildContentDispositionHeader,
  createImageKitClientUploadAuth,
  fs,
  getImageKitConfig,
  getStorageDiagnostic,
  hasGovernanceCommitteeAccess,
  isCanonicalMobileAlreadyRegistered,
  loadDatabaseState,
  loadFundConfigOnly,
  loadUserBootstrapSummary,
  normalizeBdMobile,
  path,
  publicVerifyRateLimiter,
  resolveOptionalAuthUser,
  uploadRateLimiter,
  uploadToImageKit,
  validateAndDecodeUpload,
  verifyDigitalAgreementByToken,
  type AuthenticatedRequest,
  type Response,
  type UploadDocumentCategory,
} from '../shared.ts';
import {
  UPLOADS_DIR,
  ALLOWED_LOCAL_UPLOAD_TYPES,
} from '../mediaHelpers.ts';

export function registerUploadsAndPublicRoutes(apiRouter: Router): void {
apiRouter.get('/uploads/:filename', (req, res) => {
  try {
    const safeName = path.basename(String(req.params.filename || ''));
    if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    const expectedContentType = ALLOWED_LOCAL_UPLOAD_TYPES[ext];
    if (!expectedContentType) {
      res.status(400).json({ error: 'Unsupported uploaded file extension.' });
      return;
    }

    const uploadsRoot = path.resolve(UPLOADS_DIR);
    const filePath = path.resolve(uploadsRoot, safeName);
    if (!filePath.startsWith(uploadsRoot + path.sep)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }

    if (fs.existsSync(filePath)) {
      const isSensitiveDoc =
        /^(member-nid-|member-kyc-|member-signature-|member-signed-agreement-|nominee-identity-|nominee-kyc-|contribution-receipt-|loan-repayment-slip-)/i.test(
          safeName
        );
      res.setHeader('Content-Type', expectedContentType);
      res.setHeader('Content-Disposition', buildContentDispositionHeader('inline', safeName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Download-Options', 'noopen');
      if (isSensitiveDoc) {
        res.setHeader('Cache-Control', 'private, max-age=300, must-revalidate');
        res.setHeader('Vary', 'Cookie');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      }
      res.send(fs.readFileSync(filePath));
      return;
    }

    res.status(404).json({ error: 'Uploaded file not found.' });
  } catch (err) {
    console.error('Upload fetch error:', err);
    res.status(502).json({ error: 'Failed to retrieve file from storage.' });
  }
});

const ALLOWED_UPLOAD_CATEGORIES = new Set<UploadDocumentCategory>([
  'cooperative-constitution',
  'member-kyc-photo',
  'member-nid-front',
  'member-nid-back',
  'member-signature',
  'member-signed-agreement',
  'nominee-kyc-photo',
  'nominee-identity-front',
  'nominee-identity-back',
  'contribution-receipt',
  'loan-repayment-slip',
  'meeting-agenda',
  'document',
]);

const PUBLIC_SIGNUP_UPLOAD_CATEGORIES = new Set<UploadDocumentCategory>([
  'member-kyc-photo',
  'member-nid-front',
  'member-nid-back',
  'member-signature',
  'member-signed-agreement',
  'nominee-kyc-photo',
  'nominee-identity-front',
  'nominee-identity-back',
]);


async function handleFileUpload(req: AuthenticatedRequest, res: Response) {
  try {
    const rawData = String(req.body?.fileBase64 || req.body?.imageBase64 || '').trim();
    const rawName = String(req.body?.name || 'member-upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    const fallbackMimeType = String(req.body?.mimeType || '').trim() || undefined;
    const rawCategory = String(req.body?.category || '').trim() as UploadDocumentCategory;
    const category: UploadDocumentCategory | undefined = ALLOWED_UPLOAD_CATEGORIES.has(rawCategory)
      ? rawCategory
      : undefined;

    const optionalUser = await resolveOptionalAuthUser(req);
    if (category === 'cooperative-constitution' && optionalUser?.role !== 'admin') {
      res.status(403).json({
        error: 'Only administrators can upload the official cooperative constitution PDF.',
      });
      return;
    }

    if (category === 'meeting-agenda') {
      if (!optionalUser) {
        res.status(401).json({
          error: 'Authentication required to upload a meeting agenda PDF.',
        });
        return;
      }
      const stateForUpload = await loadDatabaseState();
      if (!hasGovernanceCommitteeAccess(stateForUpload, optionalUser)) {
        res.status(403).json({
          error:
            'Only admin, Shura members, and Accounts Committee members can upload a meeting agenda PDF.',
        });
        return;
      }
    }

    const effectiveCategory: UploadDocumentCategory = category || 'document';
    if (!optionalUser && !PUBLIC_SIGNUP_UPLOAD_CATEGORIES.has(effectiveCategory)) {
      res.status(401).json({
        error: 'Authentication required to upload this document category.',
      });
      return;
    }

    const explicitSubject = String(req.body?.subject || '').trim();
    const subject =
      explicitSubject ||
      (optionalUser ? `${optionalUser.memberCode}-${optionalUser.name}` : undefined);

    let decoded: ReturnType<typeof validateAndDecodeUpload>;
    try {
      decoded = validateAndDecodeUpload({
        rawData,
        rawName,
        category,
        subject,
        fallbackMimeType,
      });
    } catch (validationErr) {
      res.status(400).json({
        error: validationErr instanceof Error ? validationErr.message : 'Invalid upload payload.',
      });
      return;
    }

    if (category === 'meeting-agenda' && !decoded.isPdf) {
      res.status(400).json({
        error: 'Meeting agenda attachment must be a valid PDF document (max 10 MB).',
      });
      return;
    }

    // 1. Primary provider: ImageKit.io Media Storage (supports both PDFs & photos)
    const imagekitConfig = getImageKitConfig();
    if (imagekitConfig) {
      const uploaded = await uploadToImageKit({
        fileName: decoded.filename,
        base64Payload: decoded.base64Payload,
        mimeType: decoded.mimeType,
        category: decoded.category,
        config: imagekitConfig,
      });
      res.json({
        url: uploaded.url,
        provider: uploaded.provider,
        fileId: uploaded.fileId,
        mimeType: decoded.mimeType,
        filename: decoded.filename,
        originalName: rawName,
        category: decoded.category,
        sizeBytes: decoded.buffer.length,
      });
      return;
    }

    // 2. Legacy image-only provider fallback if IMGBB_API_KEY is explicitly configured
    const imgbbApiKey = process.env.IMGBB_API_KEY?.trim();
    if (imgbbApiKey && !decoded.isPdf) {
      try {
        const formBody = new URLSearchParams();
        formBody.set('key', imgbbApiKey);
        formBody.set('image', decoded.base64Payload);
        formBody.set('name', decoded.filename);

        const imgbbRes = await fetch('https://api.imgbb.com/1/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: formBody.toString(),
        });

        const imgbbJson = (await imgbbRes.json()) as {
          success?: boolean;
          data?: { url?: string; display_url?: string };
          error?: { message?: string };
        };

        if (imgbbRes.ok && imgbbJson.success && imgbbJson.data) {
          res.json({
            url: imgbbJson.data.display_url || imgbbJson.data.url,
            provider: 'imgbb',
            mimeType: decoded.mimeType,
            filename: decoded.filename,
            originalName: rawName,
            category: decoded.category,
            sizeBytes: decoded.buffer.length,
          });
          return;
        }
        console.warn(
          '[Upload] Legacy ImgBB fallback rejected upload, falling back to local vault:',
          imgbbJson.error?.message || imgbbRes.status
        );
      } catch (imgbbErr) {
        console.warn('[Upload] Legacy ImgBB fallback error, falling back to local vault:', imgbbErr);
      }
    }

    // 3. Graceful local vault disk fallback for both PDFs & photos when ImageKit credentials are omitted
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(UPLOADS_DIR, decoded.filename), decoded.buffer);

    res.json({
      url: `/api/uploads/${decoded.filename}`,
      provider: 'local_vault',
      mimeType: decoded.mimeType,
      filename: decoded.filename,
      originalName: rawName,
      category: decoded.category,
      sizeBytes: decoded.buffer.length,
    });
  } catch (err) {
    console.error('File upload error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to process file upload.',
    });
  }
}

apiRouter.post('/upload/imagekit-auth', uploadRateLimiter, async (req: AuthenticatedRequest, res) => {
  try {
    const rawCategory = String(req.body?.category || '').trim() as UploadDocumentCategory;
    const category: UploadDocumentCategory = ALLOWED_UPLOAD_CATEGORIES.has(rawCategory)
      ? rawCategory
      : 'document';

    const optionalUser = await resolveOptionalAuthUser(req);
    if (category === 'cooperative-constitution' && optionalUser?.role !== 'admin') {
      res.status(403).json({
        error: 'Only administrators can upload the official cooperative constitution PDF.',
      });
      return;
    }
    if (category === 'meeting-agenda') {
      if (!optionalUser) {
        res.status(401).json({
          error: 'Authentication required to upload a meeting agenda PDF.',
        });
        return;
      }
      const stateForUpload = await loadDatabaseState();
      if (!hasGovernanceCommitteeAccess(stateForUpload, optionalUser)) {
        res.status(403).json({
          error:
            'Only admin, Shura members, and Accounts Committee members can upload a meeting agenda PDF.',
        });
        return;
      }
    }
    if (!optionalUser && !PUBLIC_SIGNUP_UPLOAD_CATEGORIES.has(category)) {
      res.status(401).json({
        error: 'Authentication required to upload this document category.',
      });
      return;
    }

    const cfg = getImageKitConfig();
    if (!cfg || !cfg.publicKey) {
      res.json({ available: false });
      return;
    }

    const rawMime = String(req.body?.mimeType || '').trim().toLowerCase();
    const rawName = String(req.body?.name || 'member-upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    const explicitSubject = String(req.body?.subject || '').trim();
    const subject =
      explicitSubject ||
      (optionalUser ? `${optionalUser.memberCode}-${optionalUser.name}` : undefined);

    const extFromMime: Record<string, string> = {
      'application/pdf': 'pdf',
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };
    const ext =
      extFromMime[rawMime] ||
      (/\.pdf$/i.test(rawName)
        ? 'pdf'
        : /\.png$/i.test(rawName)
          ? 'png'
          : /\.webp$/i.test(rawName)
            ? 'webp'
            : /\.gif$/i.test(rawName)
              ? 'gif'
              : 'jpg');
    const isPdf = ext === 'pdf';

    if (category === 'meeting-agenda' && !isPdf) {
      res.status(400).json({
        error: 'Meeting agenda attachment must be a valid PDF document (max 10 MB).',
      });
      return;
    }

    if (IDENTITY_DOC_CATEGORIES.has(category) && !['png', 'jpg', 'webp'].includes(ext)) {
      res.status(400).json({
        error: 'Identity documents must be uploaded as PNG, JPG, or WEBP images (max 2 MB).',
      });
      return;
    }

    const auth = createImageKitClientUploadAuth({
      category,
      subject,
      rawName,
      ext,
      isPdf,
      config: cfg,
    });

    res.json({
      available: true,
      ...auth,
      category,
    });
  } catch (err) {
    console.error('ImageKit auth signature error:', err);
    res.status(500).json({ error: 'Failed to prepare ImageKit.io upload authorization.' });
  }
});

apiRouter.post('/upload', uploadRateLimiter, handleFileUpload);
apiRouter.post('/upload/imgbb', uploadRateLimiter, handleFileUpload);

apiRouter.get('/constitution', async (_req, res) => {
  try {
    const cfg = await loadFundConfigOnly();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      constitutionPdfUrl: cfg.constitutionPdfUrl || null,
      constitutionPdfName: cfg.constitutionPdfName || null,
      constitutionUploadedAt: cfg.constitutionUploadedAt || null,
      constitutionUploadedBy: cfg.constitutionUploadedBy || null,
      fundName: cfg.fundName,
    });
  } catch (err) {
    console.error('Constitution fetch error:', err);
    res.status(500).json({ error: 'Failed to load constitution document details.' });
  }
});

apiRouter.get('/public/verify-agreement/:token', publicVerifyRateLimiter, async (req, res) => {
  try {
    const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!rawToken || rawToken.length > 128) {
      res.status(400).json({
        found: false,
        error: 'A valid Agreement ID or Member ID is required.',
      });
      return;
    }

    const state = await loadDatabaseState();
    const verification = verifyDigitalAgreementByToken(state, rawToken);
    if (!verification) {
      res.status(404).json({
        found: false,
        projectHeading: state.fundConfig?.fundName?.trim() || 'Amanah Cooperative',
        error: 'No digital membership agreement record matched this verification code.',
      });
      return;
    }

    res.json({
      found: true,
      verification,
    });
  } catch (err) {
    console.error('Public agreement verify error:', err);
    res.status(500).json({
      found: false,
      error: 'Unable to verify digital agreement record at this moment.',
    });
  }
});

apiRouter.get('/auth/bootstrap-status', async (_req, res) => {
  try {
    const summary = await loadUserBootstrapSummary();
    const diag = getStorageDiagnostic();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      hasMembers: summary.hasMembers,
      activeMembersCount: summary.activeMembersCount,
      storageEngine: diag.storageEngine,
    });
  } catch (err) {
    console.error('Bootstrap status error:', err);
    res.status(500).json({ error: 'Failed to inspect cooperative setup status.' });
  }
});

apiRouter.get('/auth/references', async (_req, res) => {
  try {
    const summary = await loadUserBootstrapSummary();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      members: summary.activeReferences,
      hasMembers: summary.hasMembers,
    });
  } catch (err) {
    console.error('Reference list error:', err);
    res.status(500).json({ error: 'Failed to load reference members.' });
  }
});

apiRouter.post('/auth/check-preapproved-mobile', authRateLimiter, async (req, res) => {
  try {
    const rawMobile = typeof req.body?.mobile === 'string' ? req.body.mobile : '';
    const normalizedMobile = normalizeBdMobile(rawMobile);
    if (!normalizedMobile) {
      res.json({
        validFormat: false,
        normalizedMobile: null,
        listed: false,
      });
      return;
    }

    const state = await loadDatabaseState();
    const phones = state.preApprovedPhones || [];
    const listed = phones.some(
      (entry) => normalizeBdMobile(entry.phone) === normalizedMobile
    );
    const alreadyRegistered = isCanonicalMobileAlreadyRegistered(
      state.users || [],
      phones,
      normalizedMobile
    );
    res.json({
      validFormat: true,
      normalizedMobile,
      listed,
      ...(alreadyRegistered ? { alreadyRegistered: true } : {}),
    });
  } catch (err) {
    console.error('Check pre-approved mobile error:', err);
    res.status(500).json({ error: 'Failed to verify mobile number status.' });
  }
});

}
