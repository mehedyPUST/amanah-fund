export type BdBankCategory =
  | 'islamic'
  | 'state_owned'
  | 'private_commercial'
  | 'specialized'
  | 'foreign';

export interface BdBankEntry {
  name: string;
  category: BdBankCategory;
  branches: string[];
}

const COMMON_METROPOLITAN_BRANCHES = [
  'Principal Branch, Motijheel',
  'Motijheel Branch, Dhaka',
  'Dilkusha Branch, Dhaka',
  'Gulshan Branch, Dhaka',
  'Banani Branch, Dhaka',
  'Dhanmondi Branch, Dhaka',
  'Uttara Branch, Dhaka',
  'Mirpur Branch, Dhaka',
  'Kawran Bazar Branch, Dhaka',
  'Mohakhali Branch, Dhaka',
  'Farmgate Branch, Dhaka',
  'Bashundhara Branch, Dhaka',
  'Mohammadpur Branch, Dhaka',
  'Malibagh Branch, Dhaka',
  'Paltan Branch, Dhaka',
  'Savar Branch, Dhaka',
  'Gazipur Chowrasta Branch, Gazipur',
  'Tongi Branch, Gazipur',
  'Narayanganj Branch, Narayanganj',
  'Agrabad Branch, Chattogram',
  'Khatunganj Branch, Chattogram',
  'Nasirabad Branch, Chattogram',
  'Zindabazar Branch, Sylhet',
  'Ambarkhana Branch, Sylhet',
  'Rajshahi Branch, Rajshahi',
  'Khulna Branch, Khulna',
  'Bogura Branch, Bogura',
  'Cumilla Branch, Cumilla',
  'Barishal Branch, Barishal',
  'Rangpur Branch, Rangpur',
  'Mymensingh Branch, Mymensingh',
];

function mergeBranches(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const list of lists) {
    for (const item of list) {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

export const BD_BANK_CATEGORY_ORDER: BdBankCategory[] = [
  'islamic',
  'state_owned',
  'private_commercial',
  'specialized',
  'foreign',
];

export const BD_BANKS: BdBankEntry[] = [
  // 1. Islamic Shariah-Based Commercial Banks
  {
    name: 'Islami Bank Bangladesh PLC',
    category: 'islamic',
    branches: mergeBranches(
      [
        'Local Office, Dilkusha, Dhaka',
        'Head Office Complex Corporate Branch, Dhaka',
        'Motijheel Branch, Dhaka',
        'Dilkusha Branch, Dhaka',
        'Foreign Exchange Corporate Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'New Market Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Gulshan Branch, Dhaka',
        'Gulshan Circle-1 Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Baridhara Branch, Dhaka',
        'Bashundhara Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Uttara Sector-11 Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Mirpur-1 Branch, Dhaka',
        'Pallabi Branch, Dhaka',
        'Agargaon Branch, Dhaka',
        'Farmgate Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Mohammadpur Krishi Market Branch, Dhaka',
        'Malibagh Branch, Dhaka',
        'Mouchak Branch, Dhaka',
        'Khilgaon Branch, Dhaka',
        'Rampura Branch, Dhaka',
        'Badda Branch, Dhaka',
        'Motijheel VIP Road Branch, Dhaka',
        'Paltan Branch, Dhaka',
        'Nawabpur Road Branch, Dhaka',
        'Chawk Mughultuli Branch, Dhaka',
        'Jatrabari Branch, Dhaka',
        'Shyampur Branch, Dhaka',
        'Keraniganj Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Ashulia Branch, Dhaka',
        'Gazipur Chowrasta Branch, Gazipur',
        'Tongi Branch, Gazipur',
        'Board Bazar Branch, Gazipur',
        'Konabari Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Chashara Branch, Narayanganj',
        'Khatunganj Corporate Branch, Chattogram',
        'Agrabad Corporate Branch, Chattogram',
        'Asadganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Chowkbazar Branch, Chattogram',
        'Nasirabad Branch, Chattogram',
        'Pahartali Branch, Chattogram',
        'Anderkilla Branch, Chattogram',
        'Bohaddarhat Branch, Chattogram',
        'Chattogram EPZ Branch, Chattogram',
        'Sylhet Branch, Taltola, Sylhet',
        'Zindabazar Branch, Sylhet',
        'Ambarkhana Branch, Sylhet',
        'Dargah Gate Branch, Sylhet',
        'South Surma Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'New Market Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Daulatpur Branch, Khulna',
        'Sonadanga Branch, Khulna',
        'Bogura Thana Road Branch, Bogura',
        'Baragola Branch, Bogura',
        'Cumilla Kandirpar Branch, Cumilla',
        'Cumilla Chawkbazar Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
        'Mymensingh Branch, Mymensingh',
        'Feni Branch, Feni',
        'Noakhali Maijdee Branch, Noakhali',
        'Jashore Branch, Jashore',
        'Kushtia Branch, Kushtia',
        'Dinajpur Branch, Dinajpur',
        'Tangail Branch, Tangail',
        'Cox\'s Bazar Branch, Cox\'s Bazar',
      ]
    ),
  },
  {
    name: 'Al-Arafah Islami Bank PLC',
    category: 'islamic',
    branches: mergeBranches(
      [
        'Head Office Corporate Branch, Purana Paltan, Dhaka',
        'Motijheel Branch, Dhaka',
        'Dilkusha Branch, Dhaka',
        'VIP Road Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Gulshan Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Mohammadpur Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Mouchak Branch, Dhaka',
        'Khilgaon Branch, Dhaka',
        'Jatrabari Branch, Dhaka',
        'Nawabpur Branch, Dhaka',
        'Islampur Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Gazipur Chowrasta Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'O.R. Nizam Road Branch, Chattogram',
        'Sylhet Zindabazar Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
        'Mymensingh Branch, Mymensingh',
      ]
    ),
  },
  {
    name: 'Shahjalal Islami Bank PLC',
    category: 'islamic',
    branches: mergeBranches(
      [
        'Dhaka Main Branch, Gulshan Avenue, Dhaka',
        'Motijheel Branch, Dhaka',
        'Dilkusha Branch, Dhaka',
        'Foreign Exchange Branch, Dhaka',
        'Gulshan South Avenue Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Panthapath Branch, Dhaka',
        'Bijoynagar Branch, Dhaka',
        'Bangshal Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Joydebpur Chowrasta Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Muradpur Branch, Chattogram',
        'Sylhet Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
      ]
    ),
  },
  {
    name: 'Social Islami Bank PLC',
    category: 'islamic',
    branches: mergeBranches(
      [
        'Principal Branch, City Center, Motijheel, Dhaka',
        'Foreign Exchange Branch, Dilkusha, Dhaka',
        'Gulshan Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Panthapath Branch, Dhaka',
        'Nawabpur Branch, Dhaka',
        'Moulvibazar Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Tongi Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Sylhet Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
      ]
    ),
  },
  {
    name: 'Export Import Bank of Bangladesh PLC (EXIM Bank)',
    category: 'islamic',
    branches: mergeBranches(
      [
        'Head Office Corporate Branch, Gulshan-1, Dhaka',
        'Motijheel Branch, Dhaka',
        'Dilkusha Branch, Dhaka',
        'Gulshan Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Panthapath Branch, Dhaka',
        'Moulvibazar Branch, Dhaka',
        'Nawabpur Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Gazipur Chowrasta Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Sylhet Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
      ]
    ),
  },
  {
    name: 'First Security Islami Bank PLC',
    category: 'islamic',
    branches: mergeBranches(
      [
        'Dilkusha Branch, Dhaka',
        'Motijheel Branch, Dhaka',
        'Gulshan Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Bangshal Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Tongi Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Sylhet Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
      ]
    ),
  },
  {
    name: 'Union Bank PLC',
    category: 'islamic',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Global Islami Bank PLC',
    category: 'islamic',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'ICB Islamic Bank Limited',
    category: 'islamic',
    branches: mergeBranches(
      ['Principal Branch, Kawran Bazar, Dhaka', 'Motijheel Branch, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },

  // 2. State-Owned Commercial Banks
  {
    name: 'Sonali Bank PLC',
    category: 'state_owned',
    branches: mergeBranches(
      [
        'Local Office, Motijheel, Dhaka',
        'Head Office Corporate Branch, Dilkusha, Dhaka',
        'Ramna Corporate Branch, Dhaka',
        'Bangabandhu Avenue Corporate Branch, Dhaka',
        'Dhaka University Campus Corporate Branch, Dhaka',
        'BUET Branch, Dhaka',
        'Dhanmondi Corporate Branch, Dhaka',
        'Gulshan Corporate Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Uttara Model Town Corporate Branch, Dhaka',
        'Mirpur Cantonment Branch, Dhaka',
        'Mirpur Section-1 Branch, Dhaka',
        'Agargaon Corporate Branch, Dhaka',
        'Farmgate Corporate Branch, Dhaka',
        'Kawran Bazar Corporate Branch, Dhaka',
        'Mohakhali Corporate Branch, Dhaka',
        'Mohammadpur Branch, Dhaka',
        'Nawabpur Corporate Branch, Dhaka',
        'Savar Cantonment Branch, Dhaka',
        'Savar Bazar Branch, Dhaka',
        'Gazipur Corporate Branch, Gazipur',
        'Tongi Industrial Area Corporate Branch, Gazipur',
        'Narayanganj Corporate Branch, Narayanganj',
        'Agrabad Corporate Branch, Chattogram',
        'Laldighi Corporate Branch, Chattogram',
        'Khatunganj Corporate Branch, Chattogram',
        'Chattogram University Branch, Chattogram',
        'Sylhet Corporate Branch, Sylhet',
        'Rajshahi Corporate Branch, Rajshahi',
        'Khulna Corporate Branch, Khulna',
        'Bogura Corporate Branch, Bogura',
        'Cumilla Corporate Branch, Cumilla',
        'Barishal Corporate Branch, Barishal',
        'Rangpur Corporate Branch, Rangpur',
        'Mymensingh Corporate Branch, Mymensingh',
      ],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Agrani Bank PLC',
    category: 'state_owned',
    branches: mergeBranches(
      [
        'Principal Branch, Motijheel, Dhaka',
        'Foreign Exchange Corporate Branch, Dilkusha, Dhaka',
        'Ramna Corporate Branch, Dhaka',
        'Bangabandhu Avenue Corporate Branch, Dhaka',
        'Dhaka University Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Gulshan Corporate Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Uttara Model Town Branch, Dhaka',
        'Mirpur Section-1 Branch, Dhaka',
        'Farmgate Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Wasa Corporate Branch, Kawran Bazar, Dhaka',
        'Savar Branch, Dhaka',
        'Gazipur Branch, Gazipur',
        'Narayanganj Corporate Branch, Narayanganj',
        'Agrabad Corporate Branch, Chattogram',
        'Laldighi East Corporate Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Sylhet Corporate Branch, Sylhet',
        'Rajshahi Corporate Branch, Rajshahi',
        'Khulna Corporate Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
        'Mymensingh Branch, Mymensingh',
      ],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Janata Bank PLC',
    category: 'state_owned',
    branches: mergeBranches(
      [
        'Janata Bhaban Corporate Branch, Motijheel, Dhaka',
        'Local Office, Dilkusha, Dhaka',
        'Foreign Exchange Corporate Branch, Dhaka',
        'Ramna Corporate Branch, Dhaka',
        'Dhanmondi Corporate Branch, Dhaka',
        'Gulshan Circle-2 Corporate Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Uttara Model Town Corporate Branch, Dhaka',
        'Mirpur Corporate Branch, Dhaka',
        'Kawran Bazar Corporate Branch, Dhaka',
        'Mohakhali Corporate Branch, Dhaka',
        'Dhaka University Campus Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Gazipur Branch, Gazipur',
        'Narayanganj Corporate Branch, Narayanganj',
        'Agrabad Corporate Branch, Chattogram',
        'Laldighi Corporate Branch, Chattogram',
        'Sylhet Corporate Branch, Sylhet',
        'Rajshahi Corporate Branch, Rajshahi',
        'Khulna Corporate Branch, Khulna',
        'Bogura Corporate Branch, Bogura',
        'Cumilla Corporate Branch, Cumilla',
        'Barishal Corporate Branch, Barishal',
        'Rangpur Corporate Branch, Rangpur',
        'Mymensingh Corporate Branch, Mymensingh',
      ],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Rupali Bank PLC',
    category: 'state_owned',
    branches: mergeBranches(
      [
        'Local Office, Dilkusha, Dhaka',
        'Motijheel Corporate Branch, Dhaka',
        'Ramna Corporate Branch, Dhaka',
        'Purana Paltan Corporate Branch, Dhaka',
        'Agrabad Corporate Branch, Chattogram',
      ],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Bangladesh Development Bank PLC (BDBL)',
    category: 'state_owned',
    branches: mergeBranches(
      ['Head Office Principal Branch, Kawran Bazar, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'BASIC Bank PLC',
    category: 'state_owned',
    branches: mergeBranches(
      ['Main Branch, Sena Kalyan Bhaban, Motijheel, Dhaka', 'Shantinagar Branch, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },

  // 3. Private Commercial Banks
  {
    name: 'Dutch-Bangla Bank PLC (DBBL)',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Local Office, Motijheel, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Gulshan Branch, Dhaka',
        'Gulshan Circle-2 Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Uttara Sonargaon Janapath Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Mirpur Circle-10 Branch, Dhaka',
        'Pallabi Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Bashundhara Branch, Dhaka',
        'Elephant Road Branch, Dhaka',
        'Shantinagar Branch, Dhaka',
        'Bijoynagar Branch, Dhaka',
        'Motijheel Foreign Exchange Branch, Dhaka',
        'Nawabpur Branch, Dhaka',
        'Islampur Branch, Dhaka',
        'Narayanganj Branch, Narayanganj',
        'Savar Branch, Dhaka',
        'Gazipur Chowrasta Branch, Gazipur',
        'Tongi Branch, Gazipur',
        'Agrabad Branch, Chattogram',
        'O.R. Nizam Road Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Halishahar Branch, Chattogram',
        'Sylhet Branch, Sylhet',
        'Ambarkhana Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
        'Mymensingh Branch, Mymensingh',
      ]
    ),
  },
  {
    name: 'BRAC Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Gulshan Branch, Gulshan-2, Dhaka',
        'Gulshan-1 Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Motijheel Branch, Dhaka',
        'Dilkusha Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Uttara Jashimuddin Avenue Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Asad Gate Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Bashundhara Branch, Dhaka',
        'Eskaton Branch, Dhaka',
        'Rampura Branch, Dhaka',
        'Banasree Branch, Dhaka',
        'Nawabpur Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Gazipur Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Kazir Dewri Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Nasirabad Branch, Chattogram',
        'Sylhet Zindabazar Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
        'Mymensingh Branch, Mymensingh',
      ]
    ),
  },
  {
    name: 'City Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Principal Office Branch, Motijheel, Dhaka',
        'Gulshan Avenue Branch, Dhaka',
        'Gulshan-1 Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Bashundhara Branch, Dhaka',
        'VIP Road Branch, Dhaka',
        'Islampur Branch, Dhaka',
        'Nawabpur Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'O.R. Nizam Road Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Zindabazar Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
      ]
    ),
  },
  {
    name: 'Eastern Bank PLC (EBL)',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Principal Office Branch, Dilkusha, Dhaka',
        'Gulshan Branch, Gulshan-2, Dhaka',
        'Gulshan North Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Bashundhara Branch, Dhaka',
        'Motijheel Branch, Dhaka',
        'Narayanganj Branch, Narayanganj',
        'Savar Branch, Dhaka',
        'Agrabad Branch, Chattogram',
        'O.R. Nizam Road Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Sylhet Chouhatta Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
      ]
    ),
  },
  {
    name: 'Pubali Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Principal Branch, Motijheel, Dhaka',
        'Dilkusha Corporate Branch, Dhaka',
        'Babubazar Branch, Dhaka',
        'Nawabpur Road Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Gulshan Model Town Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Uttara Model Town Branch, Dhaka',
        'Mirpur Branch, Dhaka',
        'Farmgate Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Elephant Road Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Gazipur Branch, Gazipur',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Laldighi East Branch, Chattogram',
        'Sylhet Main Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
        'Barishal Branch, Barishal',
        'Rangpur Branch, Rangpur',
        'Mymensingh Branch, Mymensingh',
      ]
    ),
  },
  {
    name: 'Prime Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Motijheel Branch, Dhaka',
        'Foreign Exchange Branch, Dilkusha, Dhaka',
        'Gulshan Branch, Dhaka',
        'Banani Branch, Dhaka',
        'Dhanmondi Branch, Dhaka',
        'Satmasjid Road Branch, Dhaka',
        'Uttara Branch, Dhaka',
        'Mirpur-1 Branch, Dhaka',
        'Kawran Bazar Branch, Dhaka',
        'Mohakhali Branch, Dhaka',
        'Elephant Road Branch, Dhaka',
        'Mouchak Branch, Dhaka',
        'Savar Branch, Dhaka',
        'Narayanganj Branch, Narayanganj',
        'Agrabad Branch, Chattogram',
        'Khatunganj Branch, Chattogram',
        'Jubilee Road Branch, Chattogram',
        'Sylhet Branch, Sylhet',
        'Rajshahi Branch, Rajshahi',
        'Khulna Branch, Khulna',
        'Bogura Branch, Bogura',
        'Cumilla Branch, Cumilla',
      ]
    ),
  },
  {
    name: 'AB Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Bank Asia PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Principal Office Branch, Motijheel, Dhaka',
        'Corporate Branch, Paltan, Dhaka',
        'Scotia Branch, Gulshan, Dhaka',
        'MCB Dilkusha Branch, Dhaka',
      ],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Bengal Commercial Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Citizens Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Community Bank Bangladesh PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Corporate Branch, Police Plaza Concord, Gulshan-1, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Dhaka Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Local Office, Motijheel, Dhaka', 'Foreign Exchange Branch, Dilkusha, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'IFIC Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Federation Branch, Motijheel, Dhaka', 'Purana Paltan Branch, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Jamuna Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Meghna Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Mercantile Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Main Branch, Dilkusha, Dhaka', 'Bijoynagar Branch, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Midland Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Modhumoti Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Mutual Trust Bank PLC (MTB)',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Corporate Head Office Branch, Gulshan-1, Dhaka', 'Principal Branch, Motijheel, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'National Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'National Credit & Commerce Bank PLC (NCC Bank)',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'NRB Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'NRB Commercial Bank PLC (NRBC Bank)',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'One Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Premier Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Banani Corporate Branch, Dhaka', 'Motijheel Branch, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Shimanto Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Principal Branch, Peelkhana, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'South Bangla Agriculture & Commerce Bank PLC (SBAC)',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Southeast Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Principal Branch, Dilkusha, Dhaka', 'Corporate Branch, Gulshan, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Standard Bank PLC',
    category: 'private_commercial',
    branches: COMMON_METROPOLITAN_BRANCHES,
  },
  {
    name: 'Trust Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      [
        'Principal Branch, Dhaka Cantonment, Dhaka',
        'Sena Kalyan Bhaban Branch, Motijheel, Dhaka',
        'Radisson Water Garden Branch, Dhaka',
      ],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'United Commercial Bank PLC (UCB)',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Corporate Head Office Branch, Gulshan Avenue, Dhaka', 'Principal Branch, Motijheel, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Uttara Bank PLC',
    category: 'private_commercial',
    branches: mergeBranches(
      ['Local Office, Motijheel, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },

  // 4. Specialized Banks
  {
    name: 'Bangladesh Krishi Bank (BKB)',
    category: 'specialized',
    branches: mergeBranches(
      ['Local Principal Office, Motijheel, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Probashi Kallyan Bank',
    category: 'specialized',
    branches: mergeBranches(
      ['Principal Branch, Eskaton, Dhaka'],
      COMMON_METROPOLITAN_BRANCHES
    ),
  },
  {
    name: 'Rajshahi Krishi Unnayan Bank (RAKUB)',
    category: 'specialized',
    branches: [
      'Head Office Branch, Rajshahi',
      'Rajshahi Branch, Rajshahi',
      'Bogura Branch, Bogura',
      'Rangpur Branch, Rangpur',
      'Dinajpur Branch, Dinajpur',
      'Pabna Branch, Pabna',
      'Sirajganj Branch, Sirajganj',
      'Naogaon Branch, Naogaon',
      'Natore Branch, Natore',
      'Dhaka Corporate Branch, Dhaka',
    ],
  },

  // 5. Foreign Commercial Banks
  {
    name: 'Standard Chartered Bank',
    category: 'foreign',
    branches: [
      'Gulshan North Branch, Dhaka',
      'Gulshan South Branch, Dhaka',
      'Motijheel Branch, Dhaka',
      'Dhanmondi Branch, Dhaka',
      'Uttara Branch, Dhaka',
      'Kawran Bazar Branch, Dhaka',
      'Banani Branch, Dhaka',
      'Agrabad Branch, Chattogram',
      'Nasirabad Branch, Chattogram',
      'Sylhet Branch, Sylhet',
      'Bogura Branch, Bogura',
      'Khulna Branch, Khulna',
    ],
  },
  {
    name: 'The Hongkong and Shanghai Banking Corporation Limited (HSBC)',
    category: 'foreign',
    branches: [
      'Gulshan Main Office, Dhaka',
      'Motijheel Branch, Dhaka',
      'Dhanmondi Branch, Dhaka',
      'Uttara Branch, Dhaka',
      'Agrabad Branch, Chattogram',
    ],
  },
  {
    name: 'Commercial Bank of Ceylon PLC',
    category: 'foreign',
    branches: [
      'Motijheel Branch, Dhaka',
      'Gulshan Branch, Dhaka',
      'Dhanmondi Branch, Dhaka',
      'Uttara Branch, Dhaka',
      'Mirpur Branch, Dhaka',
      'Shantinagar Branch, Dhaka',
      'Narayanganj Branch, Narayanganj',
      'Agrabad Branch, Chattogram',
      'Jubilee Road Branch, Chattogram',
      'Sylhet Branch, Sylhet',
    ],
  },
  {
    name: 'Bank Al-Falah Limited',
    category: 'foreign',
    branches: [
      'Motijheel Branch, Dhaka',
      'Gulshan Branch, Dhaka',
      'Dhanmondi Branch, Dhaka',
      'Uttara Branch, Dhaka',
      'Mirpur Branch, Dhaka',
      'Agrabad Branch, Chattogram',
      'Sylhet Branch, Sylhet',
    ],
  },
  {
    name: 'Citibank N.A.',
    category: 'foreign',
    branches: ['Dhaka Main Branch, Gulshan Avenue, Dhaka', 'Motijheel Branch, Dhaka'],
  },
  {
    name: 'Habib Bank Limited',
    category: 'foreign',
    branches: [
      'Gulshan Branch, Dhaka',
      'Motijheel Branch, Dhaka',
      'Agrabad Branch, Chattogram',
      'Sylhet Branch, Sylhet',
    ],
  },
  {
    name: 'State Bank of India',
    category: 'foreign',
    branches: [
      'Gulshan Branch, Dhaka',
      'Motijheel Branch, Dhaka',
      'Uttara Branch, Dhaka',
      'Agrabad Branch, Chattogram',
      'Sylhet Branch, Sylhet',
      'Rajshahi Branch, Rajshahi',
      'Khulna Branch, Khulna',
    ],
  },
  {
    name: 'Woori Bank',
    category: 'foreign',
    branches: [
      'Dhaka Branch, Gulshan Avenue, Dhaka',
      'Motijheel Branch, Dhaka',
      'Uttara Branch, Dhaka',
      'Chattogram Branch, Chattogram',
    ],
  },
  {
    name: 'National Bank of Pakistan',
    category: 'foreign',
    branches: [
      'Motijheel Branch, Dhaka',
      'Gulshan Branch, Dhaka',
      'Agrabad Branch, Chattogram',
      'Sylhet Branch, Sylhet',
    ],
  },
];

const BANK_MAP = new Map<string, BdBankEntry>(BD_BANKS.map((bank) => [bank.name, bank]));

export function isKnownBdBank(bankName: string): boolean {
  return BANK_MAP.has(bankName.trim());
}

export function getBranchesForBank(bankName: string): string[] {
  const entry = BANK_MAP.get(bankName.trim());
  return entry ? entry.branches : [];
}

export function getBanksByCategory(category: BdBankCategory): BdBankEntry[] {
  return BD_BANKS.filter((bank) => bank.category === category);
}
