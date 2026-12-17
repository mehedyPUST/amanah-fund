'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  BarChart2,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  HeartHandshake,
  Lightbulb,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Sparkles,
  ThumbsUp,
  Trash2,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import type { AppLocale } from '../i18n/config.ts';
import { translateRoleLabel } from '../i18n/messages.ts';
import { queryKeys } from '../lib/queryKeys.ts';
import type {
  ActiveMemberDirectoryItem,
  AiRewriteTone,
  AiSpamCheckResult,
  CommunityCategory,
  CommunityComment,
  CommunityPost,
  CommunityPostLink,
  CommunityPostLinkKind,
  CommunityReactionType,
  PublicUser,
} from '../types/coop.ts';
import { api } from '../utils/api.ts';
import {
  MAX_COMMUNITY_POST_LINKS,
  extractPostUrlList,
  isSpamCheckBlockingPost,
  normalizeAndValidatePostLinks,
} from '../utils/communityLinks.ts';
import { formatDateTime, formatMoney, formatShortDate } from '../utils/format.ts';
import { subscribeRealtimeEvents } from '../utils/realtimeClient.ts';
import { ActionModal } from './ActionModal.tsx';
import {
  CommunityPostLinksList,
  FormattedCommunityText,
} from './CommunityTextWithLinks.tsx';
import { useToast } from './ToastProvider.tsx';

interface CommunityViewProps {
  user: PublicUser;
  isShuraMember?: boolean;
  isAccountsMember?: boolean;
  onRefreshWorkspace?: () => void;
  onViewMemberProfile?: (memberId: string) => void;
}

type CommunityTab = 'feed' | 'members';
type FeedFilter = 'all' | 'pinned' | 'hidden' | CommunityCategory;

const CATEGORIES: CommunityCategory[] = [
  'General',
  'Qard Hasan',
  'Halal Ventures',
  'Announcements',
  'Help & Support',
];

const REACTION_OPTIONS: Array<{
  type: CommunityReactionType;
  Icon: typeof ThumbsUp;
}> = [
  { type: 'like', Icon: ThumbsUp },
  { type: 'support', Icon: HeartHandshake },
  { type: 'celebrate', Icon: Award },
  { type: 'helpful', Icon: Lightbulb },
];

const EMOJI_CHOICES: Array<{ emoji: string; key: string }> = [
  { emoji: '🤝', key: 'Handshake' },
  { emoji: '🤲', key: 'Dua' },
  { emoji: '🕌', key: 'Mosque' },
  { emoji: '🌙', key: 'Crescent' },
  { emoji: '💚', key: 'Green heart' },
  { emoji: '🙏', key: 'Thankful' },
  { emoji: '✨', key: 'Sparkles' },
  { emoji: '🎉', key: 'Celebration' },
  { emoji: '👍', key: 'Thumbs up' },
  { emoji: '👏', key: 'Clap' },
  { emoji: '❤️', key: 'Heart' },
  { emoji: '😊', key: 'Smile' },
  { emoji: '🙌', key: 'Raising hands' },
  { emoji: '💡', key: 'Idea' },
  { emoji: '✅', key: 'Approved' },
  { emoji: '📌', key: 'Pin' },
  { emoji: '📅', key: 'Calendar' },
  { emoji: '📈', key: 'Growth' },
];

interface DraftLinkRow {
  url: string;
  label: string;
  kind: 'auto' | CommunityPostLinkKind;
}

type ConfirmDialogState =
  | null
  | {
      kind: 'publish_post';
      links: CommunityPostLink[];
    }
  | {
      kind: 'save_edit';
      postId: string;
      links: CommunityPostLink[];
    }
  | {
      kind: 'delete_post';
      post: CommunityPost;
    }
  | {
      kind: 'delete_comment';
      postId: string;
      comment: CommunityComment;
    }
  | {
      kind: 'moderate_post';
      post: CommunityPost;
      action: 'pin' | 'unpin' | 'lock' | 'unlock' | 'hide' | 'restore';
    }
  | {
      kind: 'mute_member';
      userId: string;
      name: string;
      muted: boolean;
    };

export function CommunityView({
  user,
  onRefreshWorkspace,
  onViewMemberProfile,
}: CommunityViewProps) {
  const t = useTranslations('Community');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as AppLocale;
  const toast = useToast();
  const queryClient = useQueryClient();
  const isAdmin = user.role === 'admin';

  const [activeTab, setActiveTab] = useState<CommunityTab>('feed');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [memberSearch, setMemberSearch] = useState('');

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [category, setCategory] = useState<CommunityCategory>('General');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);

  // Links composer
  const [linksOpen, setLinksOpen] = useState(false);
  const [draftLinks, setDraftLinks] = useState<DraftLinkRow[]>([]);
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkKind, setNewLinkKind] = useState<'auto' | CommunityPostLinkKind>('auto');

  // Poll composer
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);

  // AI tools state
  const [rewriteTone, setRewriteTone] = useState<AiRewriteTone>('clear');
  const [rewriting, setRewriting] = useState(false);
  const [rewriteFeedback, setRewriteFeedback] = useState<string | null>(null);
  const [checkingSpam, setCheckingSpam] = useState(false);
  const [spamCheckResult, setSpamCheckResult] = useState<AiSpamCheckResult | null>(null);

  // Edit post state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<CommunityCategory>('General');
  const [editLinks, setEditLinks] = useState<DraftLinkRow[]>([]);
  const [editNewLinkUrl, setEditNewLinkUrl] = useState('');
  const [editNewLinkLabel, setEditNewLinkLabel] = useState('');
  const [editSpamCheck, setEditSpamCheck] = useState<AiSpamCheckResult | null>(null);
  const [checkingEditSpam, setCheckingEditSpam] = useState(false);

  // Comments & polls
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [submittingCommentPostId, setSubmittingCommentPostId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [pollSelections, setPollSelections] = useState<Record<string, string[]>>({});
  const [votingPollId, setVotingPollId] = useState<string | null>(null);

  // Modal & busy states
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const postsQuery = useQuery({
    queryKey: queryKeys.community.posts(),
    queryFn: () => api.getCommunityPosts(),
  });

  const draftsQuery = useQuery({
    queryKey: ['community', 'drafts'] as const,
    queryFn: () => api.getCommunityDrafts(),
  });

  const membersQuery = useQuery({
    queryKey: queryKeys.members.active(),
    queryFn: () => api.getActiveMembers(),
  });

  useEffect(() => {
    return subscribeRealtimeEvents({
      'community:updated': () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.community.posts() });
        void queryClient.invalidateQueries({ queryKey: ['community', 'drafts'] });
      },
      'members:updated': () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.members.active() });
      },
    });
  }, [queryClient]);

  const posts = postsQuery.data?.posts ?? [];
  const drafts = draftsQuery.data?.posts ?? [];
  const activeMembers: ActiveMemberDirectoryItem[] = membersQuery.data?.members ?? [];

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (feedFilter === 'pinned' && !post.isPinned) return false;
      if (feedFilter === 'hidden' && post.status !== 'hidden') return false;
      if (
        feedFilter !== 'all' &&
        feedFilter !== 'pinned' &&
        feedFilter !== 'hidden' &&
        post.category !== feedFilter
      ) {
        return false;
      }
      if (!q) return true;
      const inTitle = post.title.toLowerCase().includes(q);
      const inContent = post.content.toLowerCase().includes(q);
      const inAuthor =
        post.authorName.toLowerCase().includes(q) || post.authorCode.toLowerCase().includes(q);
      const inComments = (post.comments || []).some(
        (c) =>
          c.content.toLowerCase().includes(q) || c.authorName.toLowerCase().includes(q)
      );
      return inTitle || inContent || inAuthor || inComments;
    });
  }, [posts, feedFilter, searchQuery]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return activeMembers;
    return activeMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        (m.occupation || '').toLowerCase().includes(q) ||
        (m.presentDistrict || '').toLowerCase().includes(q)
    );
  }, [activeMembers, memberSearch]);

  const pinnedCount = useMemo(() => posts.filter((p) => p.isPinned).length, [posts]);

  function buildValidatedDraftLinks(rows: DraftLinkRow[]): {
    links: CommunityPostLink[];
    error?: string;
  } {
    return normalizeAndValidatePostLinks(
      rows.map((r) => ({
        url: r.url,
        label: r.label || undefined,
        kind: r.kind === 'auto' ? undefined : r.kind,
      }))
    );
  }

  function handleAddDraftLink() {
    if (draftLinks.length >= MAX_COMMUNITY_POST_LINKS) {
      toast.warning(t('invalidLinkTitle'), t('maxLinksError', { max: MAX_COMMUNITY_POST_LINKS }));
      return;
    }
    const candidate = normalizeAndValidatePostLinks([
      {
        url: newLinkUrl,
        label: newLinkLabel || undefined,
        kind: newLinkKind === 'auto' ? undefined : newLinkKind,
      },
    ]);
    if (candidate.error || candidate.links.length === 0) {
      toast.error(t('invalidLinkTitle'), candidate.error || t('invalidUrlError'));
      return;
    }
    const added = candidate.links[0];
    if (draftLinks.some((d) => d.url === added.url)) {
      toast.info(t('invalidLinkTitle'), t('duplicateLinkError'));
      return;
    }
    setDraftLinks((prev) => [
      ...prev,
      {
        url: added.url,
        label: added.label || '',
        kind: added.kind || 'link',
      },
    ]);
    setNewLinkUrl('');
    setNewLinkLabel('');
    setNewLinkKind('auto');
    setSpamCheckResult(null);
  }

  function handleAddEditLink() {
    if (editLinks.length >= MAX_COMMUNITY_POST_LINKS) {
      toast.warning(t('invalidLinkTitle'), t('maxLinksError', { max: MAX_COMMUNITY_POST_LINKS }));
      return;
    }
    const candidate = normalizeAndValidatePostLinks([
      { url: editNewLinkUrl, label: editNewLinkLabel || undefined },
    ]);
    if (candidate.error || candidate.links.length === 0) {
      toast.error(t('invalidLinkTitle'), candidate.error || t('invalidUrlError'));
      return;
    }
    const added = candidate.links[0];
    if (editLinks.some((d) => d.url === added.url)) {
      toast.info(t('invalidLinkTitle'), t('duplicateLinkError'));
      return;
    }
    setEditLinks((prev) => [
      ...prev,
      { url: added.url, label: added.label || '', kind: added.kind || 'link' },
    ]);
    setEditNewLinkUrl('');
    setEditNewLinkLabel('');
    setEditSpamCheck(null);
  }

  async function handleAiRewrite() {
    if (!title.trim() && !content.trim()) {
      toast.info(t('writeDraftTitle'), t('writeDraftDesc'));
      return;
    }
    setRewriting(true);
    setRewriteFeedback(null);
    try {
      const res = await api.rewriteWithAi({
        context: 'community_post',
        title: title.trim() || undefined,
        text: content.trim() || title.trim(),
        tone: rewriteTone,
      });
      if (res.result.rewrittenTitle !== undefined && title.trim()) {
        setTitle(res.result.rewrittenTitle);
      }
      if (res.result.rewrittenText) {
        setContent(res.result.rewrittenText);
      }
      const feedbackText =
        res.result.improvements?.[0] || t('rewrittenToneFeedback', { tone: rewriteTone });
      setRewriteFeedback(feedbackText);
      toast.success(t('aiRewrite'), feedbackText);
    } catch (err) {
      toast.error(
        t('aiRewriteUnavailableTitle'),
        err instanceof Error ? err.message : t('aiRewriteUnavailableDesc')
      );
    } finally {
      setRewriting(false);
    }
  }

  async function runSpamScan(
    targetTitle: string,
    targetContent: string,
    targetLinks: CommunityPostLink[]
  ): Promise<AiSpamCheckResult | null> {
    setCheckingSpam(true);
    try {
      const res = await api.checkCommunitySpam({
        title: targetTitle,
        content: targetContent,
        links: targetLinks,
      });
      setSpamCheckResult(res.spamCheck);
      return res.spamCheck;
    } catch (err) {
      toast.error(
        t('linkSafetyFailedTitle'),
        err instanceof Error ? err.message : t('linkSafetyVerifyError')
      );
      return null;
    } finally {
      setCheckingSpam(false);
    }
  }

  async function handlePreparePublish() {
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (cleanTitle.length < 3 || cleanContent.length < 3) {
      toast.error(t('publishFailedTitle'), t('writeDraftDesc'));
      return;
    }

    const linksRes = buildValidatedDraftLinks(draftLinks);
    if (linksRes.error) {
      toast.error(t('invalidLinkTitle'), linksRes.error);
      return;
    }

    if (pollOpen) {
      const cleanQ = pollQuestion.trim();
      const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (cleanQ.length < 3 || cleanOpts.length < 2) {
        toast.error(t('invalidPollTitle'), t('invalidPollDesc'));
        return;
      }
    }

    const urls = extractPostUrlList({
      title: cleanTitle,
      content: cleanContent,
      links: linksRes.links,
    });

    if (urls.length > 0 || spamCheckResult === null) {
      const scan = await runSpamScan(cleanTitle, cleanContent, linksRes.links);
      if (scan && isSpamCheckBlockingPost(scan, urls.length > 0)) {
        toast.error(
          t('blockedFlaggedTitle'),
          t('blockedFlaggedDesc', { reason: scan.reason })
        );
        return;
      }
    } else if (isSpamCheckBlockingPost(spamCheckResult, urls.length > 0)) {
      toast.error(
        t('blockedFlaggedTitle'),
        t('blockedFlaggedDesc', { reason: spamCheckResult.reason })
      );
      return;
    }

    setConfirmDialog({ kind: 'publish_post', links: linksRes.links });
  }

  function startEditPost(post: CommunityPost) {
    setEditingPostId(post.id);
    setEditTitle(post.title);
    setEditContent(post.content);
    setEditCategory(post.category);
    setEditLinks(
      (post.links || []).map((l) => ({
        url: l.url,
        label: l.label || '',
        kind: l.kind || 'link',
      }))
    );
    setEditNewLinkUrl('');
    setEditNewLinkLabel('');
    setEditSpamCheck(null);
  }

  async function handlePrepareSaveEdit(postId: string) {
    const cleanTitle = editTitle.trim();
    const cleanContent = editContent.trim();
    if (cleanTitle.length < 3 || cleanContent.length < 3) {
      toast.error(t('updateFailedTitle'), t('writeDraftDesc'));
      return;
    }
    const linksRes = buildValidatedDraftLinks(editLinks);
    if (linksRes.error) {
      toast.error(t('invalidLinkTitle'), linksRes.error);
      return;
    }

    const urls = extractPostUrlList({
      title: cleanTitle,
      content: cleanContent,
      links: linksRes.links,
    });

    setCheckingEditSpam(true);
    try {
      const scanRes = await api.checkCommunitySpam({
        title: cleanTitle,
        content: cleanContent,
        links: linksRes.links,
      });
      setEditSpamCheck(scanRes.spamCheck);
      if (isSpamCheckBlockingPost(scanRes.spamCheck, urls.length > 0)) {
        toast.error(
          t('blockedSaveTitle'),
          t('blockedSaveDesc', { reason: scanRes.spamCheck.reason })
        );
        return;
      }
      setConfirmDialog({ kind: 'save_edit', postId, links: linksRes.links });
    } catch (err) {
      toast.error(
        t('linkSafetyFailedTitle'),
        err instanceof Error ? err.message : t('linkSafetyVerifyEditError')
      );
    } finally {
      setCheckingEditSpam(false);
    }
  }

  async function handleConfirmModal(inputValue: string) {
    if (!confirmDialog) return;
    setModalBusy(true);
    try {
      if (confirmDialog.kind === 'publish_post') {
        const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
        await api.createCommunityPost({
          category,
          title: title.trim(),
          content: content.trim(),
          links: confirmDialog.links.length > 0 ? confirmDialog.links : undefined,
          poll:
            pollOpen && pollQuestion.trim().length >= 3 && cleanOpts.length >= 2
              ? {
                  question: pollQuestion.trim(),
                  allowMultiple: pollAllowMultiple,
                  options: cleanOpts,
                }
              : undefined,
        });
        setTitle('');
        setContent('');
        setDraftLinks([]);
        setLinksOpen(false);
        setPollOpen(false);
        setPollQuestion('');
        setPollOptions(['', '']);
        setPollAllowMultiple(false);
        setSpamCheckResult(null);
        setRewriteFeedback(null);
        setComposerOpen(false);
        toast.success(t('postPublishedTitle'), t('postPublishedDesc'));
      } else if (confirmDialog.kind === 'save_edit') {
        await api.updateCommunityPost(confirmDialog.postId, {
          category: editCategory,
          title: editTitle.trim(),
          content: editContent.trim(),
          links: confirmDialog.links,
        });
        setEditingPostId(null);
        setEditSpamCheck(null);
        toast.success(t('postUpdatedTitle'), t('postUpdatedDesc'));
      } else if (confirmDialog.kind === 'delete_post') {
        await api.deleteCommunityPost(confirmDialog.post.id, inputValue.trim() || undefined);
        toast.success(t('postDeletedTitle'), t('postDeletedDesc'));
      } else if (confirmDialog.kind === 'delete_comment') {
        await api.deleteCommunityComment(confirmDialog.postId, confirmDialog.comment.id);
        toast.success(t('commentRemovedTitle'), t('commentRemovedDesc'));
      } else if (confirmDialog.kind === 'moderate_post') {
        await api.moderateCommunityPost(
          confirmDialog.post.id,
          confirmDialog.action,
          inputValue.trim() || undefined
        );
        const verb = t(`moderationActions.${confirmDialog.action}.verb`);
        toast.success(
          t('moderationAppliedTitle'),
          t('moderationAppliedDesc', { action: verb })
        );
      } else if (confirmDialog.kind === 'mute_member') {
        await api.toggleCommunityMuteMember(
          confirmDialog.userId,
          confirmDialog.muted,
          inputValue.trim() || undefined
        );
        toast.success(
          confirmDialog.muted ? t('memberMutedTitle') : t('memberUnmutedTitle'),
          confirmDialog.muted
            ? t('memberMutedDesc', { name: confirmDialog.name })
            : t('memberUnmutedDesc', { name: confirmDialog.name })
        );
      }

      setConfirmDialog(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.community.posts() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.members.active() });
      onRefreshWorkspace?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : tCommon('error');
      toast.error(tCommon('error'), msg);
    } finally {
      setModalBusy(false);
    }
  }

  async function handleReact(postId: string, type: CommunityReactionType) {
    try {
      const res = await api.reactCommunityPost(postId, type);
      queryClient.setQueryData<{ posts: CommunityPost[] }>(
        queryKeys.community.posts(),
        (old) =>
          old
            ? { posts: old.posts.map((p) => (p.id === postId ? res.post : p)) }
            : old
      );
    } catch (err) {
      toast.error(
        t('reactionFailedTitle'),
        err instanceof Error ? err.message : t('reactionFailedDesc')
      );
    }
  }

  async function handleAddComment(postId: string) {
    const text = (commentDrafts[postId] || '').trim();
    if (!text) return;
    setSubmittingCommentPostId(postId);
    try {
      const res = await api.addCommunityComment(postId, text);
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      queryClient.setQueryData<{ posts: CommunityPost[] }>(
        queryKeys.community.posts(),
        (old) =>
          old
            ? { posts: old.posts.map((p) => (p.id === postId ? res.post : p)) }
            : old
      );
    } catch (err) {
      toast.error(
        t('commentFailedTitle'),
        err instanceof Error ? err.message : t('commentFailedDesc')
      );
    } finally {
      setSubmittingCommentPostId(null);
    }
  }

  async function handleSaveCommentEdit(postId: string, commentId: string) {
    const text = editingCommentText.trim();
    if (!text) return;
    try {
      const res = await api.updateCommunityComment(postId, commentId, text);
      setEditingCommentId(null);
      setEditingCommentText('');
      queryClient.setQueryData<{ posts: CommunityPost[] }>(
        queryKeys.community.posts(),
        (old) =>
          old
            ? { posts: old.posts.map((p) => (p.id === postId ? res.post : p)) }
            : old
      );
    } catch (err) {
      toast.error(
        t('commentUpdateFailedTitle'),
        err instanceof Error ? err.message : t('commentUpdateFailedDesc')
      );
    }
  }

  async function handleVotePoll(postId: string, optionIds: string[]) {
    if (optionIds.length === 0) return;
    setVotingPollId(postId);
    try {
      const res = await api.voteCommunityPoll(postId, optionIds);
      queryClient.setQueryData<{ posts: CommunityPost[] }>(
        queryKeys.community.posts(),
        (old) =>
          old
            ? { posts: old.posts.map((p) => (p.id === postId ? res.post : p)) }
            : old
      );
    } catch (err) {
      toast.error(
        t('pollVoteFailedTitle'),
        err instanceof Error ? err.message : t('pollVoteFailedDesc')
      );
    } finally {
      setVotingPollId(null);
    }
  }

  async function handlePublishDraft(draftId: string) {
    try {
      await api.publishCommunityDraft(draftId);
      toast.success(t('postPublishedTitle'), t('postPublishedDesc'));
      await queryClient.invalidateQueries({ queryKey: queryKeys.community.posts() });
      await queryClient.invalidateQueries({ queryKey: ['community', 'drafts'] });
    } catch (err) {
      toast.error(
        t('publishFailedTitle'),
        err instanceof Error ? err.message : t('publishFailedDesc')
      );
    }
  }

  const composerUrls = useMemo(
    () =>
      extractPostUrlList({
        title,
        content,
        links: buildValidatedDraftLinks(draftLinks).links,
      }),
    [title, content, draftLinks]
  );

  const composerBlockedBySpam = isSpamCheckBlockingPost(
    spamCheckResult,
    composerUrls.length > 0
  );

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="amanah-card-teal backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {t('toolbarEyebrow')}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {t('toolbarHeading')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label={t('tabsAria')}
              className="inline-flex rounded-xl bg-slate-100/90 dark:bg-slate-900/90 p-1 border border-slate-200/70 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'feed'}
                onClick={() => setActiveTab('feed')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  activeTab === 'feed'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{t('tabFeed')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'members'}
                onClick={() => setActiveTab('members')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  activeTab === 'members'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>{t('tabMembers')}</span>
              </button>
            </div>

            {activeTab === 'feed' && !user.communityMuted && (
              <button
                type="button"
                onClick={() => setComposerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
              >
                {composerOpen ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>{t('closeComposer')}</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('newPost')}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Summary stats row */}
        <div className="mt-3.5 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>{t('timelineStatsPosts', { count: posts.length })}</span>
          <span aria-hidden="true">·</span>
          <span>{t('timelineStatsPinned', { count: pinnedCount })}</span>
          <span aria-hidden="true">·</span>
          <span>{t('timelineStatsMembers', { count: activeMembers.length })}</span>
        </div>
      </div>

      {/* Muted notice */}
      {user.communityMuted && (
        <div className="rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/50 p-4 flex items-start gap-3">
          <VolumeX className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              {t('mutedBannerTitle')}
            </h3>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-0.5">
              {t('mutedBannerDesc')}
            </p>
          </div>
        </div>
      )}

      {activeTab === 'feed' ? (
        <div className="space-y-5">
          {/* Quick prompt bar when composer closed */}
          {!composerOpen && !user.communityMuted && (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="w-full text-left rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/80 dark:bg-slate-900/75 hover:bg-white dark:hover:bg-slate-900 p-4 flex items-center gap-3 shadow-sm transition-colors"
            >
              <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <span className="text-sm text-slate-500 dark:text-slate-400 flex-1">
                {t('whatsOnYourMind', { name: user.name.split(' ')[0] || user.name })}
              </span>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {t('newPost')}
              </span>
            </button>
          )}

          {/* Post Composer */}
          {composerOpen && !user.communityMuted && (
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/70 bg-white/95 dark:bg-slate-900/95 p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {t('createPostHeading')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('postingAs', { name: user.name })} {user.memberCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={t('closeComposer')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('labelTopic')}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CommunityCategory)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {t(`categories.${cat}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('labelHeadline')}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={140}
                    placeholder={t('placeholderHeadline')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('labelMessagePre')} <span className="font-mono text-emerald-700 dark:text-emerald-400">@Name</span>{' '}
                  {t('labelMessagePost')}
                </label>
                <textarea
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setSpamCheckResult(null);
                  }}
                  rows={4}
                  maxLength={4000}
                  placeholder={t('placeholderPostBody')}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {rewriteFeedback && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                  {t('aiRewriteApplied', { feedback: rewriteFeedback })}
                </div>
              )}

              {/* Attached Links Builder */}
              {linksOpen && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {t('shareLinksCount', {
                        count: draftLinks.length,
                        max: MAX_COMMUNITY_POST_LINKS,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLinksOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {draftLinks.length > 0 && (
                    <div className="space-y-1.5">
                      {draftLinks.map((lnk, idx) => {
                        const isFlagged = spamCheckResult?.flaggedLinks?.includes(lnk.url);
                        return (
                          <div
                            key={`${lnk.url}-${idx}`}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                              isFlagged
                                ? 'border-red-300 bg-red-50/80 dark:border-red-800 dark:bg-red-950/40'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-slate-900 dark:text-white truncate">
                                {lnk.label || lnk.url}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">{lnk.url}</div>
                            </div>
                            {isFlagged && (
                              <span className="text-[11px] font-semibold text-red-600 dark:text-red-400 shrink-0">
                                {t('flaggedLink')}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setDraftLinks((prev) => prev.filter((_, i) => i !== idx));
                                setSpamCheckResult(null);
                              }}
                              aria-label={t('removeLinkAria')}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="url"
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder={t('placeholderLinkUrl')}
                      className="sm:col-span-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={newLinkLabel}
                      onChange={(e) => setNewLinkLabel(e.target.value)}
                      placeholder={t('placeholderLinkLabel')}
                      className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={newLinkKind}
                      onChange={(e) =>
                        setNewLinkKind(e.target.value as 'auto' | CommunityPostLinkKind)
                      }
                      aria-label={t('linkKindAria')}
                      className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                    >
                      <option value="auto">{t('linkShortAuto')}</option>
                      <option value="photo">{t('linkShortPhoto')}</option>
                      <option value="video">{t('linkShortVideo')}</option>
                      <option value="document">{t('linkShortDoc')}</option>
                      <option value="link">{t('linkShortWeb')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddDraftLink}
                      className="sm:col-span-1 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white px-2.5 py-1.5 text-xs font-semibold hover:opacity-90"
                    >
                      {t('addLinkBtn')}
                    </button>
                  </div>
                </div>
              )}

              {/* Attached Poll Builder */}
              {pollOpen && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <BarChart2 className="w-3.5 h-3.5 text-emerald-600" />
                      {t('communityPollTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPollOpen(false)}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      {t('removePoll')}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder={t('placeholderPollQuestion')}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                  />
                  <div className="space-y-1.5">
                    {pollOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) =>
                            setPollOptions((prev) =>
                              prev.map((o, i) => (i === idx ? e.target.value : o))
                            )
                          }
                          placeholder={t('placeholderPollOption', { num: idx + 1 })}
                          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        />
                        {pollOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={t('removeOptionAria')}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {pollOptions.length < 6 ? (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => [...prev, ''])}
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        + {t('addOption')}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">{t('maxPollOptions')}</span>
                    )}
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={pollAllowMultiple}
                        onChange={(e) => setPollAllowMultiple(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>{t('allowMultipleChoices')}</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Spam / Link Shield Status Banner */}
              {spamCheckResult && (
                <div
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    composerBlockedBySpam
                      ? 'border-red-300 bg-red-50/90 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200'
                      : spamCheckResult.riskLevel === 'caution'
                        ? 'border-amber-300 bg-amber-50/90 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                        : 'border-emerald-300 bg-emerald-50/90 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      {composerBlockedBySpam ? (
                        <ShieldAlert className="w-4 h-4" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" />
                      )}
                      {composerBlockedBySpam
                        ? t('spamBlockedTitle')
                        : spamCheckResult.riskLevel === 'caution'
                          ? t('spamCautionTitle')
                          : t('spamSafeTitle')}
                    </span>
                    <span className="text-[11px] opacity-80">
                      {spamCheckResult.checkedWith === 'groq'
                        ? t('checkedWithGroq')
                        : t('checkedWithGuard')}
                    </span>
                  </div>
                  <p>{spamCheckResult.reason}</p>
                  {spamCheckResult.flaggedLinks.length > 0 && (
                    <p className="text-[11px] opacity-90">
                      {t('flaggedListPrefix', { list: spamCheckResult.flaggedLinks.join(', ') })}
                    </p>
                  )}
                </div>
              )}

              {/* Composer Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5 relative">
                  <button
                    type="button"
                    onClick={() => setEmojiMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Smile className="w-3.5 h-3.5" />
                    <span>{t('emojiBtn')}</span>
                  </button>

                  {emojiMenuOpen && (
                    <div className="absolute left-0 bottom-10 z-30 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-lg grid grid-cols-6 gap-1">
                      {EMOJI_CHOICES.map((em) => (
                        <button
                          key={em.emoji}
                          type="button"
                          onClick={() => {
                            setContent((prev) => `${prev}${em.emoji}`);
                            setEmojiMenuOpen(false);
                          }}
                          title={t(`emojis.${em.key}`)}
                          aria-label={t('links.insertNamedEmojiAria', {
                            label: t(`emojis.${em.key}`),
                          })}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-base"
                        >
                          {em.emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setLinksOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{t('addLinkToggle')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPollOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                    <span>{t('attachPollBtn')}</span>
                  </button>

                  <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                    <select
                      value={rewriteTone}
                      onChange={(e) => setRewriteTone(e.target.value as AiRewriteTone)}
                      aria-label={t('aiToneAria')}
                      className="bg-transparent px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700"
                    >
                      <option value="clear">{t('toneClear')}</option>
                      <option value="concise">{t('toneConcise')}</option>
                      <option value="formal">{t('toneFormal')}</option>
                    </select>
                    <button
                      type="button"
                      disabled={rewriting}
                      onClick={() => void handleAiRewrite()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 disabled:opacity-50"
                    >
                      {rewriting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{rewriting ? t('rewriting') : t('aiRewrite')}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={checkingSpam}
                    onClick={() =>
                      void runSpamScan(
                        title.trim(),
                        content.trim(),
                        buildValidatedDraftLinks(draftLinks).links
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {checkingSpam ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>{checkingSpam ? t('scanning') : t('spamCheckShort')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={checkingSpam || composerBlockedBySpam}
                  onClick={() => void handlePreparePublish()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {checkingSpam
                      ? t('checkingLinksBtn')
                      : composerBlockedBySpam
                        ? t('linkBlockedBtn')
                        : t('publishPostBtn')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Author's Drafts (e.g., auto-saved from loan approvals) */}
          {drafts.length > 0 && (
            <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t('communityDraftsHeading', { count: drafts.length })}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {t('communityDraftsDesc')}
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {drafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="rounded-xl border border-amber-200/70 dark:border-amber-800/50 bg-white/90 dark:bg-slate-900/85 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {draft.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                        {draft.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePublishDraft(draft.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        {t('publishPostBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDialog({ kind: 'delete_post', post: draft })}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                        aria-label={t('deletePostBtn')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFeedFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  feedFilter === 'all'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                {t('filterAllTopics')}
              </button>
              <button
                type="button"
                onClick={() => setFeedFilter('pinned')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  feedFilter === 'pinned'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                {t('filterPinned')}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setFeedFilter('hidden')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    feedFilter === 'hidden'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {t('filterHiddenAdmin')}
                </button>
              )}
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFeedFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    feedFilter === cat
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {t(`categories.${cat}`)}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('searchFeedPlaceholder')}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Posts Feed */}
          {postsQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton height={160} borderRadius={16} />
              <Skeleton height={160} borderRadius={16} />
            </div>
          ) : postsQuery.isError ? (
            <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
              <div className="font-semibold">{t('feedUnavailableTitle')}</div>
              <p className="text-xs mt-1">{t('feedUnavailableDesc')}</p>
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/75 p-8 text-center space-y-3">
              <MessageSquare className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('emptyFeedTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {searchQuery || feedFilter !== 'all'
                  ? t('emptyFeedFiltered')
                  : t('emptyFeedDefault')}
              </p>
              {!user.communityMuted && !composerOpen && (
                <button
                  type="button"
                  onClick={() => setComposerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('createFirstPost')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPosts.map((post) => {
                const isAuthor = post.authorId === user.id;
                const isEditing = editingPostId === post.id;
                const myReaction = post.reactions.find((r) => r.userId === user.id)?.type;
                const poll = post.poll;
                const totalPollVotes = poll
                  ? poll.options.reduce((sum, o) => sum + o.voterIds.length, 0)
                  : 0;
                const currentPollSelection =
                  pollSelections[post.id] ??
                  (poll
                    ? poll.options
                        .filter((o) => o.voterIds.includes(user.id))
                        .map((o) => o.id)
                    : []);

                return (
                  <article
                    key={post.id}
                    className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 shadow-sm transition-colors ${
                      post.status === 'hidden'
                        ? 'border-amber-300/80 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/20'
                        : 'border-slate-200/85 dark:border-slate-800/85 bg-white/90 dark:bg-slate-900/85'
                    }`}
                  >
                    {/* Post Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onViewMemberProfile?.(post.authorId)}
                          title={t('viewAuthorProfileTitle', { name: post.authorName })}
                          className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden border border-emerald-200/80 dark:border-emerald-800/60"
                        >
                          {post.authorPhotoUrl ? (
                            <img
                              src={post.authorPhotoUrl}
                              alt={post.authorName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            post.authorName.slice(0, 2).toUpperCase()
                          )}
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onViewMemberProfile?.(post.authorId)}
                              className="text-sm font-bold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 truncate"
                            >
                              {post.authorName}
                            </button>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {post.authorCode}
                            </span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                              {translateRoleLabel(post.authorRole, locale)}
                            </span>
                            {post.authorMuted && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-medium">
                                {t('mutedBadge')}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            <span>{t(`categories.${post.category}`)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDateTime(post.createdAt)}</span>
                            {post.updatedAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{t('edited')}</span>
                              </>
                            )}
                            {post.isPinned && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                                  <Pin className="w-3 h-3" />
                                  {t('pinned')}
                                </span>
                              </>
                            )}
                            {post.commentsLocked && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 font-semibold">
                                  <Lock className="w-3 h-3" />
                                  {t('repliesLocked')}
                                </span>
                              </>
                            )}
                            {post.status === 'hidden' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-600 dark:text-red-400 font-semibold">
                                  {t('hiddenFromMembers')}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Post Actions */}
                      <div className="flex flex-wrap items-center gap-1">
                        {isAuthor && !isEditing && (
                          <button
                            type="button"
                            onClick={() => startEditPost(post)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={t('edited')}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDialog({
                                  kind: 'moderate_post',
                                  post,
                                  action: post.isPinned ? 'unpin' : 'pin',
                                })
                              }
                              title={post.isPinned ? t('unpinTitle') : t('pinTitle')}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {post.isPinned ? (
                                <PinOff className="w-3.5 h-3.5" />
                              ) : (
                                <Pin className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDialog({
                                  kind: 'moderate_post',
                                  post,
                                  action: post.commentsLocked ? 'unlock' : 'lock',
                                })
                              }
                              title={post.commentsLocked ? t('unlockTitle') : t('lockTitle')}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {post.commentsLocked ? (
                                <Unlock className="w-3.5 h-3.5" />
                              ) : (
                                <Lock className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDialog({
                                  kind: 'moderate_post',
                                  post,
                                  action: post.status === 'hidden' ? 'restore' : 'hide',
                                })
                              }
                              title={post.status === 'hidden' ? t('restoreTitle') : t('hideTitle')}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {post.status === 'hidden' ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {!isAuthor && post.authorRole !== 'admin' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDialog({
                                    kind: 'mute_member',
                                    userId: post.authorId,
                                    name: post.authorName,
                                    muted: !post.authorMuted,
                                  })
                                }
                                title={post.authorMuted ? t('unmuteTitle') : t('muteTitle')}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {post.authorMuted ? (
                                  <Volume2 className="w-3.5 h-3.5" />
                                ) : (
                                  <VolumeX className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </>
                        )}
                        {(isAuthor || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => setConfirmDialog({ kind: 'delete_post', post })}
                            title={t('deletePostBtn')}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {post.status === 'hidden' && post.moderationReason && (
                      <div className="rounded-xl bg-amber-100/70 dark:bg-amber-950/60 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {t('moderationNoteBanner', {
                            by: post.moderatedByName || t('adminFallback'),
                            reason: post.moderationReason,
                          })}
                        </span>
                      </div>
                    )}

                    {/* Post Body or Inline Editor */}
                    {isEditing ? (
                      <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as CommunityCategory)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          >
                            {CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {t(`categories.${cat}`)}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                          />
                        </div>
                        <textarea
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          rows={3}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                        />

                        {editLinks.length > 0 && (
                          <div className="space-y-1">
                            {editLinks.map((lnk, idx) => (
                              <div
                                key={`${lnk.url}-${idx}`}
                                className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1"
                              >
                                <span className="truncate">{lnk.label || lnk.url}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditLinks((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="text-slate-400 hover:text-red-600"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="url"
                            value={editNewLinkUrl}
                            onChange={(e) => setEditNewLinkUrl(e.target.value)}
                            placeholder={t('placeholderEditLinkUrl')}
                            className="sm:col-span-6 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            value={editNewLinkLabel}
                            onChange={(e) => setEditNewLinkLabel(e.target.value)}
                            placeholder={t('placeholderLinkLabel')}
                            className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleAddEditLink}
                            className="sm:col-span-2 rounded-lg bg-slate-800 text-white text-xs font-semibold px-2.5 py-1.5"
                          >
                            {t('addLinkBtn')}
                          </button>
                        </div>

                        {editSpamCheck && (
                          <div className="text-xs text-slate-700 dark:text-slate-300">
                            {editSpamCheck.isSpam ? t('saveBlockedInline') : t('verifiedSafeInline')}{' '}
                            {editSpamCheck.reason}
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPostId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                          >
                            {tCommon('cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={checkingEditSpam}
                            onClick={() => void handlePrepareSaveEdit(post.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            {checkingEditSpam ? t('checkingLinksBtn') : tCommon('save')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {post.title}
                        </h3>
                        <FormattedCommunityText text={post.content} />
                        <CommunityPostLinksList
                          links={post.links}
                          legacyImageUrl={post.imageUrl}
                        />
                      </div>
                    )}

                    {/* Inline Community Poll */}
                    {poll && (
                      <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/65 border border-slate-200/70 dark:border-slate-800/70 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                            <BarChart2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>{poll.question}</span>
                          </div>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {t('pollVotes', { count: totalPollVotes })}
                            {poll.allowMultiple ? t('pollMultiSelect') : ''}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {poll.options.map((opt) => {
                            const pct =
                              totalPollVotes > 0
                                ? Math.round((opt.voterIds.length / totalPollVotes) * 100)
                                : 0;
                            const isSelected = currentPollSelection.includes(opt.id);
                            const votedByMe = opt.voterIds.includes(user.id);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={votingPollId === post.id}
                                onClick={() => {
                                  if (!poll.allowMultiple) {
                                    void handleVotePoll(post.id, [opt.id]);
                                  } else {
                                    const next = isSelected
                                      ? currentPollSelection.filter((id) => id !== opt.id)
                                      : [...currentPollSelection, opt.id];
                                    setPollSelections((prev) => ({ ...prev, [post.id]: next }));
                                  }
                                }}
                                className={`w-full text-left rounded-lg border p-2.5 transition-colors relative overflow-hidden ${
                                  votedByMe || isSelected
                                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                                }`}
                              >
                                <div
                                  className="absolute inset-y-0 left-0 bg-emerald-500/10 dark:bg-emerald-400/10 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                                <div className="relative flex items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                                    {votedByMe && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    )}
                                    {opt.text}
                                  </span>
                                  <span className="font-mono text-slate-500 dark:text-slate-400">
                                    {opt.voterIds.length} ({pct}%)
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {poll.allowMultiple && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={votingPollId === post.id || currentPollSelection.length === 0}
                              onClick={() => void handleVotePoll(post.id, currentPollSelection)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                            >
                              {votingPollId === post.id
                                ? t('savingVote')
                                : t('submitSelectedChoices')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Reactions & Comment Count Bar */}
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {REACTION_OPTIONS.map(({ type, Icon }) => {
                          const count = post.reactions.filter((r) => r.type === type).length;
                          const active = myReaction === type;
                          return (
                            <button
                              key={type}
                              type="button"
                              onClick={() => void handleReact(post.id, type)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                active
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-50/70 dark:bg-slate-950/50 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{t(`reactions.${type}`)}</span>
                              {count > 0 && <span className="font-mono text-[11px]">{count}</span>}
                            </button>
                          );
                        })}
                      </div>

                      <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <MessageSquare className="w-3.5 h-3.5" />
                        {t('commentsCount', { count: (post.comments || []).length })}
                      </span>
                    </div>

                    {/* Comments Thread */}
                    <div className="space-y-2.5 pt-1">
                      {(post.comments || []).map((cmt) => {
                        const isCommentAuthor = cmt.authorId === user.id;
                        const isEditingThisComment = editingCommentId === cmt.id;
                        return (
                          <div
                            key={cmt.id}
                            className="rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800/60 px-3 py-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => onViewMemberProfile?.(cmt.authorId)}
                                  className="font-semibold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400"
                                >
                                  {cmt.authorName}
                                </button>
                                <span className="text-[11px] font-mono text-slate-500">
                                  {cmt.authorCode}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  · {formatDateTime(cmt.createdAt)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {isCommentAuthor && !isEditingThisComment && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentId(cmt.id);
                                      setEditingCommentText(cmt.content);
                                    }}
                                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                )}
                                {(isCommentAuthor || isAdmin) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDialog({
                                        kind: 'delete_comment',
                                        postId: post.id,
                                        comment: cmt,
                                      })
                                    }
                                    className="p-1 text-slate-400 hover:text-red-600"
                                    aria-label={t('deleteCommentBtn')}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {isEditingThisComment ? (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  value={editingCommentText}
                                  onChange={(e) => setEditingCommentText(e.target.value)}
                                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSaveCommentEdit(post.id, cmt.id)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                                >
                                  {tCommon('save')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCommentId(null)}
                                  className="px-2 py-1 text-xs text-slate-500"
                                >
                                  {tCommon('cancel')}
                                </button>
                              </div>
                            ) : (
                              <FormattedCommunityText
                                text={cmt.content}
                                className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                              />
                            )}
                          </div>
                        );
                      })}

                      {post.commentsLocked && !isAdmin ? (
                        <p className="text-xs text-amber-700 dark:text-amber-400 italic">
                          {t('repliesLockedNotice')}
                        </p>
                      ) : !user.communityMuted ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleAddComment(post.id);
                          }}
                          className="flex items-center gap-2 pt-1"
                        >
                          <input
                            type="text"
                            value={commentDrafts[post.id] || ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            maxLength={2000}
                            placeholder={
                              post.commentsLocked
                                ? t('placeholderCommentLocked')
                                : t('placeholderComment')
                            }
                            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 px-3 py-2 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="submit"
                            disabled={
                              submittingCommentPostId === post.id ||
                              !(commentDrafts[post.id] || '').trim()
                            }
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                          >
                            {submittingCommentPostId === post.id
                              ? t('postingComment')
                              : t('postComment')}
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Members Directory Tab */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t('verifiedMembersCount', { count: activeMembers.length })}
            </h3>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={t('searchMembersPlaceholder')}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {membersQuery.isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <Skeleton height={130} borderRadius={16} />
              <Skeleton height={130} borderRadius={16} />
              <Skeleton height={130} borderRadius={16} />
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 p-8 text-center text-sm text-slate-500">
              {t('noVerifiedMatch')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMembers.map((member) => (
                <div
                  key={member.id}
                  className="rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/90 dark:bg-slate-900/85 p-4 flex flex-col justify-between gap-3 shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-sm flex items-center justify-center shrink-0 overflow-hidden">
                      {member.photoUrl ? (
                        <img
                          src={member.photoUrl}
                          alt={member.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        member.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {member.name}
                        </span>
                        {member.id === user.id && (
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {t('youTag')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {member.memberCode} · {translateRoleLabel(member.role, locale)}
                      </div>
                      {(member.occupation || member.presentDistrict) && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                          {[member.occupation, member.presentDistrict].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {t('joinedShort', { date: formatShortDate(member.joinedAt) })}
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {t('contributedLabel')}: {formatMoney(member.totalContributed)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onViewMemberProfile?.(member.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 font-semibold transition-colors"
                    >
                      {t('viewProfileBtn')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Confirmation ActionModal */}
      {confirmDialog && (
        <ActionModal
          open={Boolean(confirmDialog)}
          mode="confirm"
          tone={
            confirmDialog.kind === 'delete_post' || confirmDialog.kind === 'delete_comment'
              ? 'red'
              : confirmDialog.kind === 'moderate_post' || confirmDialog.kind === 'mute_member'
                ? 'amber'
                : 'emerald'
          }
          title={
            confirmDialog.kind === 'publish_post'
              ? t('confirmPublishTitle')
              : confirmDialog.kind === 'save_edit'
                ? t('confirmSaveEditTitle')
                : confirmDialog.kind === 'delete_post'
                  ? confirmDialog.post.authorId === user.id
                    ? t('confirmDeletePostTitle')
                    : t('confirmAdminRemovePostTitle')
                  : confirmDialog.kind === 'delete_comment'
                    ? t('confirmDeleteCommentTitle')
                    : confirmDialog.kind === 'moderate_post'
                      ? t(`moderationActions.${confirmDialog.action}.title`)
                      : confirmDialog.muted
                        ? t('confirmMuteTitle', { name: confirmDialog.name })
                        : t('confirmUnmuteTitle', { name: confirmDialog.name })
          }
          description={
            confirmDialog.kind === 'publish_post'
              ? t('confirmPublishDesc')
              : confirmDialog.kind === 'save_edit'
                ? t('confirmSaveEditDesc')
                : confirmDialog.kind === 'delete_post'
                  ? confirmDialog.post.authorId === user.id
                    ? t('confirmDeletePostDesc', { title: confirmDialog.post.title })
                    : t('confirmAdminRemovePostDesc', {
                        title: confirmDialog.post.title,
                        author: confirmDialog.post.authorName,
                      })
                  : confirmDialog.kind === 'delete_comment'
                    ? t('confirmDeleteCommentDesc')
                    : confirmDialog.kind === 'moderate_post'
                      ? t('confirmModerateDesc', {
                          action: t(`moderationActions.${confirmDialog.action}.verb`),
                        })
                      : confirmDialog.muted
                        ? t('confirmMuteDesc')
                        : t('confirmUnmuteDesc')
          }
          details={
            confirmDialog.kind === 'publish_post'
              ? [
                  { label: t('detailTopic'), value: t(`categories.${category}`) },
                  { label: t('detailHeadline'), value: title.trim() },
                  ...(confirmDialog.links.length > 0
                    ? [
                        {
                          label: t('detailLinks'),
                          value: t('linksVerifiedSafe', { count: confirmDialog.links.length }),
                        },
                      ]
                    : []),
                ]
              : confirmDialog.kind === 'delete_post'
                ? [{ label: t('detailAuthor'), value: confirmDialog.post.authorName }]
                : confirmDialog.kind === 'moderate_post'
                  ? [{ label: t('detailPost'), value: confirmDialog.post.title }]
                  : confirmDialog.kind === 'mute_member'
                    ? [{ label: t('detailMember'), value: confirmDialog.name }]
                    : undefined
          }
          inputLabel={
            (confirmDialog.kind === 'delete_post' && confirmDialog.post.authorId !== user.id) ||
            (confirmDialog.kind === 'moderate_post' && confirmDialog.action === 'hide') ||
            confirmDialog.kind === 'mute_member'
              ? t('moderationNoteInputLabel')
              : undefined
          }
          inputPlaceholder={t('moderationNotePlaceholder')}
          confirmLabel={
            confirmDialog.kind === 'publish_post'
              ? t('publishPostBtn')
              : confirmDialog.kind === 'save_edit'
                ? tCommon('save')
                : confirmDialog.kind === 'delete_post'
                  ? confirmDialog.post.authorId === user.id
                    ? t('deletePostBtn')
                    : t('removePostBtn')
                  : confirmDialog.kind === 'delete_comment'
                    ? t('deleteCommentBtn')
                    : confirmDialog.kind === 'moderate_post'
                      ? t(`moderationActions.${confirmDialog.action}.confirm`)
                      : confirmDialog.muted
                        ? t('muteMemberBtn')
                        : t('unmuteMemberBtn')
          }
          busy={modalBusy}
          onConfirm={handleConfirmModal}
          onClose={() => {
            if (!modalBusy) setConfirmDialog(null);
          }}
        />
      )}
    </div>
  );
}
