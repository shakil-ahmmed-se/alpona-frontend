/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CourierPartner,
  DeliveryMethod,
  OrderChannel,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  PaymentAttemptStatus,
  PaymentProviderCode,
  Role,
  StockTransferStatus,
  type AuditLog,
  type Category,
  type ContactMessage,
  type Coupon,
  type Campaign,
  type Customer,
  type CustomerAddress,
  type DeliveryZone,
  type InventoryItem,
  type Invoice,
  type LoyaltyEntry,
  type NewsletterSubscriber,
  type Notification,
  type Order,
  type Outlet,
  type PaymentAttempt,
  type Product,
  type ProductImage,
  type Refund,
  type ReturnRequest,
  type Review,
  type Shipment,
  type SocialAccount,
  type SocialCannedReply,
  type SocialConversation,
  type SocialMessage,
  type SocialNote,
  type StockMovement,
  type StockTransfer,
  type User,
  type Variant,
  type WishlistItem,
} from '../shared/types/domain';
import { calculateLineTotalPoisha, calculateOrderTotals, toPoisha } from '../shared/utils/money';

export interface SeededCredential {
  userId: string;
  email: string;
  password: string;
  role: Role;
  label: string;
  outletSummary: string;
}

export interface MockDatabase {
  outlets: Outlet[];
  users: User[];
  credentials: SeededCredential[];
  categories: Category[];
  products: Product[];
  productImages: ProductImage[];
  variants: Variant[];
  inventory: InventoryItem[];
  stockMovements: StockMovement[];
  stockTransfers: StockTransfer[];
  customers: Customer[];
  addresses: CustomerAddress[];
  deliveryZones: DeliveryZone[];
  coupons: Coupon[];
  campaigns: Campaign[];
  orders: Order[];
  payments: PaymentAttempt[];
  invoices: Invoice[];
  refunds: Refund[];
  shipments: Shipment[];
  auditLogs: AuditLog[];
  notifications: Notification[];
  contactMessages: ContactMessage[];
  socialAccounts: SocialAccount[];
  socialConversations: SocialConversation[];
  socialMessages: SocialMessage[];
  socialNotes: SocialNote[];
  socialTemplates: SocialCannedReply[];
  wishlists: WishlistItem[];
  reviews: Review[];
  returnRequests: ReturnRequest[];
  newsletterSubscribers: NewsletterSubscriber[];
  loyaltyLedger: LoyaltyEntry[];
  settings: {
    vatRatePercent: number;
    maxQtyPerVariantPerOrder: number;
    codFailBlockThreshold: number;
    reservationTtlMinutes: number;
    mockLatencyMsMin: number;
    mockLatencyMsMax: number;
    failureInjectionRate: number;
  };
}

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_alpona_atelier_1797252664271.jpg';

const STUDIO_IMAGES = {
  panjabi: '/src/assets/images/mens_panjabi_studio_1797252664356.jpg',
  womens: '/src/assets/images/womens_kurti_jamdani_1797252665329.jpg',
  kids: '/src/assets/images/kids_cotton_apparel_1797252665030.jpg',
  casual: '/src/assets/images/casual_denim_shirts_1797252665548.jpg',
} as const;

const COLORS = [
  { name: 'Navy', hex: '#1E3A5F' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Ivory', hex: '#EDE8DC' },
  { name: 'Crimson', hex: '#991B1B' },
  { name: 'Olive', hex: '#4D5D3B' },
  { name: 'Charcoal', hex: '#27272A' },
  { name: 'Ochre', hex: '#B45309' },
] as const;

interface ProductSeedSpec {
  catId: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  brand: string;
  fabric: string;
  baseBdt: number;
  discountBdt: number | null;
  sizes: string[];
  colorIdx: [number, number];
  image: string;
  tags: string[];
}

const PRODUCT_SPECS: ProductSeedSpec[] = [
  // MEN (15)
  { catId: 'cat-panjabi', slug: 'dhakai-embroidered-cotton-panjabi', nameEn: 'Dhakai Embroidered Cotton Panjabi', nameBn: 'ঢাকাই এমব্রয়ডারি কটন পাঞ্জাবি', brand: 'Alpona Heritage', fabric: '100% Combed Cotton', baseBdt: 2450, discountBdt: 2150, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [0, 2], image: STUDIO_IMAGES.panjabi, tags: ['eid', 'bestseller'] },
  { catId: 'cat-panjabi', slug: 'karchupi-collar-festive-panjabi', nameEn: 'Karchupi Collar Festive Panjabi', nameBn: 'কারচুপি কলার ফেস্টিভ পাঞ্জাবি', brand: 'Alpona Heritage', fabric: 'Egyptian Cotton', baseBdt: 3200, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [1, 0], image: STUDIO_IMAGES.panjabi, tags: ['festive'] },
  { catId: 'cat-panjabi', slug: 'handloom-khadi-minimal-panjabi', nameEn: 'Handloom Khadi Minimal Panjabi', nameBn: 'হ্যান্ডলুম খাদি মিনিমাল পাঞ্জাবি', brand: 'Taant Collective', fabric: 'Cumilla Khadi', baseBdt: 1950, discountBdt: 1750, sizes: ['M', 'L', 'XL'], colorIdx: [2, 5], image: STUDIO_IMAGES.panjabi, tags: ['handloom'] },
  { catId: 'cat-panjabi', slug: 'jamdani-motif-placket-panjabi', nameEn: 'Jamdani Motif Placket Panjabi', nameBn: 'জামদানি মোটিফ প্লাকেট পাঞ্জাবি', brand: 'Dhaka Loom', fabric: 'Slub Cotton', baseBdt: 2800, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [5, 1], image: STUDIO_IMAGES.panjabi, tags: ['new'] },
  { catId: 'cat-shirts', slug: 'olive-wash-linen-camp-shirt', nameEn: 'Olive Wash Linen Shirt', nameBn: 'অলিভ ওয়াশ লিনেন শার্ট', brand: 'Noor Studio', fabric: 'Cotton-Linen Blend', baseBdt: 1650, discountBdt: 1450, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [4, 2], image: STUDIO_IMAGES.casual, tags: ['summer'] },
  { catId: 'cat-shirts', slug: 'oxford-weave-everyday-shirt', nameEn: 'Oxford Weave Everyday Shirt', nameBn: 'অক্সফোর্ড উইভ এভরিডে শার্ট', brand: 'Noor Studio', fabric: '100% Cotton Oxford', baseBdt: 1550, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [0, 2], image: STUDIO_IMAGES.casual, tags: ['office'] },
  { catId: 'cat-shirts', slug: 'poplin-mandarin-collar-shirt', nameEn: 'Poplin Mandarin Collar Shirt', nameBn: 'পপলিন ম্যান্ডারিন কলার শার্ট', brand: 'Alpona Urban', fabric: 'Compact Poplin', baseBdt: 1490, discountBdt: 1290, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [5, 1], image: STUDIO_IMAGES.casual, tags: ['smart-casual'] },
  { catId: 'cat-shirts', slug: 'chambray-indigo-work-shirt', nameEn: 'Chambray Indigo Work Shirt', nameBn: 'শ্যামব্রে ইন্ডিগো ওয়ার্ক শার্ট', brand: 'Alpona Urban', fabric: 'Washed Chambray', baseBdt: 1750, discountBdt: null, sizes: ['M', 'L', 'XL'], colorIdx: [0, 5], image: STUDIO_IMAGES.casual, tags: ['new'] },
  { catId: 'cat-tshirts', slug: 'heavyweight-240gsm-tee', nameEn: 'Heavyweight 240GSM Crew Tee', nameBn: 'হেভিওয়েট ২৪০জিএসএম টি-শার্ট', brand: 'Alpona Urban', fabric: '240GSM Ring-Spun Jersey', baseBdt: 680, discountBdt: 590, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [5, 1], image: STUDIO_IMAGES.casual, tags: ['bestseller'] },
  { catId: 'cat-tshirts', slug: 'pique-knit-dhaka-polo', nameEn: 'Pique Knit Classic Polo', nameBn: 'পিকে নিট ক্লাসিক পোলো', brand: 'Noor Studio', fabric: '100% Cotton Pique', baseBdt: 990, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [0, 3], image: STUDIO_IMAGES.casual, tags: ['essential'] },
  { catId: 'cat-tshirts', slug: 'relaxed-drop-shoulder-tee', nameEn: 'Relaxed Drop-Shoulder Tee', nameBn: 'রিল্যাক্সড ড্রপ-শোল্ডার টি-শার্ট', brand: 'Alpona Urban', fabric: 'Single Jersey Cotton', baseBdt: 750, discountBdt: 650, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [4, 2], image: STUDIO_IMAGES.casual, tags: ['street'] },
  { catId: 'cat-jeans', slug: 'selvedge-indigo-tapered-jeans', nameEn: 'Selvedge Indigo Tapered Jeans', nameBn: 'সেলভেজ ইন্ডিগো ট্যাপার্ড জিন্স', brand: 'Alpona Denim', fabric: '12.5oz Comfort Denim', baseBdt: 2150, discountBdt: 1890, sizes: ['30', '32', '34', '36'], colorIdx: [0, 5], image: STUDIO_IMAGES.casual, tags: ['bestseller'] },
  { catId: 'cat-jeans', slug: 'charcoal-stretch-slim-denim', nameEn: 'Charcoal Stretch Slim Denim', nameBn: 'চারকোল স্ট্রেচ স্লিম ডেনিম', brand: 'Alpona Denim', fabric: '98% Cotton 2% Elastane', baseBdt: 1990, discountBdt: null, sizes: ['30', '32', '34', '36'], colorIdx: [5, 0], image: STUDIO_IMAGES.casual, tags: ['denim'] },
  { catId: 'cat-jeans', slug: 'relaxed-twill-chino-pant', nameEn: 'Relaxed Twill Chino Pant', nameBn: 'রিল্যাক্সড টুইল চিনো প্যান্ট', brand: 'Noor Studio', fabric: 'Brushed Cotton Twill', baseBdt: 1690, discountBdt: 1490, sizes: ['30', '32', '34', '36'], colorIdx: [4, 2], image: STUDIO_IMAGES.casual, tags: ['office'] },
  { catId: 'cat-panjabi', slug: 'silk-blend-wedding-koti-set', nameEn: 'Silk-Blend Textured Panjabi', nameBn: 'সিল্ক-ব্লেন্ড টেক্সচার্ড পাঞ্জাবি', brand: 'Alpona Heritage', fabric: 'Cotton-Silk Jacquard', baseBdt: 3650, discountBdt: 3350, sizes: ['M', 'L', 'XL'], colorIdx: [3, 0], image: STUDIO_IMAGES.panjabi, tags: ['wedding'] },

  // WOMEN (15)
  { catId: 'cat-kurtis', slug: 'emerald-jamdani-border-kurti', nameEn: 'Emerald Jamdani Border Kurti', nameBn: 'এমেরাল্ড জামদানি বর্ডার কুর্তি', brand: 'Alpona Heritage', fabric: 'Voile Cotton & Jamdani', baseBdt: 2250, discountBdt: 1990, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [1, 3], image: STUDIO_IMAGES.womens, tags: ['bestseller'] },
  { catId: 'cat-kurtis', slug: 'nakshi-stitch-linen-tunic', nameEn: 'Nakshi Stitch Linen Tunic', nameBn: 'নকশি সেলাই লিনেন টিউনিক', brand: 'Taant Collective', fabric: 'Pure Breathable Linen', baseBdt: 1850, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [2, 1], image: STUDIO_IMAGES.womens, tags: ['artisan'] },
  { catId: 'cat-kurtis', slug: 'block-print-flared-kurti', nameEn: 'Block-Print Flared Kurti', nameBn: 'ব্লক-প্রিন্ট ফ্লেয়ার্ড কুর্তি', brand: 'Dhaka Loom', fabric: 'Handloom Cotton', baseBdt: 1550, discountBdt: 1350, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [3, 6], image: STUDIO_IMAGES.womens, tags: ['summer'] },
  { catId: 'cat-kurtis', slug: 'indigo-tie-dye-everyday-kurti', nameEn: 'Indigo Batik Everyday Kurti', nameBn: 'ইন্ডিগো বাটিক এভরিডে কুর্তি', brand: 'Taant Collective', fabric: 'Soft Malmal Cotton', baseBdt: 1450, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [0, 2], image: STUDIO_IMAGES.womens, tags: ['new'] },
  { catId: 'cat-threepiece', slug: 'muslin-jamdani-three-piece', nameEn: 'Muslin Jamdani Three-Piece', nameBn: 'মসলিন জামদানি থ্রি-পিস', brand: 'Alpona Heritage', fabric: 'Half-Silk Muslin', baseBdt: 4850, discountBdt: 4450, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [1, 2], image: STUDIO_IMAGES.womens, tags: ['eid', 'bestseller'] },
  { catId: 'cat-threepiece', slug: 'chanderi-floral-embroidered-set', nameEn: 'Chanderi Embroidered Three-Piece', nameBn: 'চান্দেরি এমব্রয়ডারি থ্রি-পিস', brand: 'Noor Studio', fabric: 'Cotton Chanderi', baseBdt: 3950, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [3, 0], image: STUDIO_IMAGES.womens, tags: ['festive'] },
  { catId: 'cat-threepiece', slug: 'kantha-work-lawn-three-piece', nameEn: 'Kantha Work Lawn Three-Piece', nameBn: 'কাঁথা কাজের লন থ্রি-পিস', brand: 'Dhaka Loom', fabric: 'Swiss Lawn Cotton', baseBdt: 3450, discountBdt: 3150, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [6, 1], image: STUDIO_IMAGES.womens, tags: ['artisan'] },
  { catId: 'cat-threepiece', slug: 'ivory-zari-festive-kameez-set', nameEn: 'Ivory Zari Festive Kameez Set', nameBn: 'আইভরি জরি ফেস্টিভ কামিজ সেট', brand: 'Alpona Heritage', fabric: 'Cotton-Silk Organza', baseBdt: 4550, discountBdt: null, sizes: ['M', 'L', 'XL'], colorIdx: [2, 3], image: STUDIO_IMAGES.womens, tags: ['wedding'] },
  { catId: 'cat-sarees', slug: 'narayanganj-60-count-jamdani-saree', nameEn: 'Narayanganj 60-Count Jamdani Saree', nameBn: 'নারায়ণগঞ্জ ৬০-কাউন্ট জামদানি শাড়ি', brand: 'Dhaka Loom', fabric: 'Handwoven Muslin Jamdani', baseBdt: 8900, discountBdt: 8200, sizes: ['Free'], colorIdx: [1, 3], image: STUDIO_IMAGES.womens, tags: ['heritage', 'bestseller'] },
  { catId: 'cat-sarees', slug: 'tangail-tant-check-cotton-saree', nameEn: 'Tangail Taant Check Cotton Saree', nameBn: 'টাঙ্গাইল তাঁতের চেক কটন শাড়ি', brand: 'Taant Collective', fabric: 'Tangail Handloom Cotton', baseBdt: 2450, discountBdt: null, sizes: ['Free'], colorIdx: [3, 2], image: STUDIO_IMAGES.womens, tags: ['handloom'] },
  { catId: 'cat-sarees', slug: 'rajshahi-silk-butidar-saree', nameEn: 'Rajshahi Silk Butidar Saree', nameBn: 'রাজশাহী সিল্ক বুটিদার শাড়ি', brand: 'Alpona Heritage', fabric: 'Pure Rajshahi Silk', baseBdt: 7600, discountBdt: 6990, sizes: ['Free'], colorIdx: [0, 6], image: STUDIO_IMAGES.womens, tags: ['festive'] },
  { catId: 'cat-sarees', slug: 'monipuri-temple-border-saree', nameEn: 'Monipuri Temple Border Saree', nameBn: 'মণিপুরী টেম্পল বর্ডার শাড়ি', brand: 'Taant Collective', fabric: 'Handwoven Cotton', baseBdt: 2950, discountBdt: null, sizes: ['Free'], colorIdx: [5, 3], image: STUDIO_IMAGES.womens, tags: ['artisan'] },
  { catId: 'cat-kurtis', slug: 'slate-pleated-cotton-long-koti', nameEn: 'Pleated Cotton Long Koti Kurti', nameBn: 'প্লিটেড কটন লং কোটি কুর্তি', brand: 'Noor Studio', fabric: 'Mercerized Cotton', baseBdt: 2100, discountBdt: 1850, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [5, 1], image: STUDIO_IMAGES.womens, tags: ['office'] },
  { catId: 'cat-threepiece', slug: 'pastel-chikankari-cotton-suit', nameEn: 'Chikankari Cotton Suit Set', nameBn: 'চিকনকারি কটন স্যুট সেট', brand: 'Noor Studio', fabric: 'Mulmul Cotton', baseBdt: 3650, discountBdt: null, sizes: ['S', 'M', 'L', 'XL'], colorIdx: [2, 0], image: STUDIO_IMAGES.womens, tags: ['new'] },
  { catId: 'cat-sarees', slug: 'sirajganj-striped-everyday-saree', nameEn: 'Sirajganj Striped Everyday Saree', nameBn: 'সিরাজগঞ্জ স্ট্রাইপড এভরিডে শাড়ি', brand: 'Taant Collective', fabric: '80-Count Cotton', baseBdt: 1950, discountBdt: 1750, sizes: ['Free'], colorIdx: [4, 2], image: STUDIO_IMAGES.womens, tags: ['everyday'] },

  // KIDS & ACCESSORIES (12)
  { catId: 'cat-kids', slug: 'kids-ochre-handloom-kurta-set', nameEn: 'Kids Ochre Handloom Kurta Set', nameBn: 'কিডস গেরুয়া হ্যান্ডলুম কুর্তা সেট', brand: 'Alpona Little', fabric: 'Organic Handloom Cotton', baseBdt: 1350, discountBdt: 1190, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [6, 0], image: STUDIO_IMAGES.kids, tags: ['bestseller'] },
  { catId: 'cat-kids', slug: 'kids-sky-linen-summer-shorts', nameEn: 'Kids Sky Linen Drawstring Shorts', nameBn: 'কিডস স্কাই লিনেন শর্টস', brand: 'Alpona Little', fabric: 'Washed Cotton Linen', baseBdt: 790, discountBdt: null, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [0, 4], image: STUDIO_IMAGES.kids, tags: ['summer'] },
  { catId: 'cat-kids', slug: 'girls-jamdani-yoke-frock', nameEn: 'Girls Jamdani Yoke Cotton Frock', nameBn: 'মেয়েদের জামদানি ইয়োক কটন ফ্রক', brand: 'Alpona Little', fabric: 'Soft Voile Cotton', baseBdt: 1490, discountBdt: 1290, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [1, 3], image: STUDIO_IMAGES.kids, tags: ['eid'] },
  { catId: 'cat-kids', slug: 'boys-embroidered-eid-panjabi', nameEn: 'Boys Embroidered Eid Panjabi', nameBn: 'ছেলেদের এমব্রয়ডারি ঈদ পাঞ্জাবি', brand: 'Alpona Little', fabric: 'Combed Cotton', baseBdt: 1590, discountBdt: null, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [2, 0], image: STUDIO_IMAGES.kids, tags: ['festive'] },
  { catId: 'cat-kids', slug: 'kids-striped-organic-polo', nameEn: 'Kids Striped Organic Polo', nameBn: 'কিডস স্ট্রাইপড অর্গানিক পোলো', brand: 'Alpona Little', fabric: '100% Organic Pique', baseBdt: 690, discountBdt: 590, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [0, 6], image: STUDIO_IMAGES.kids, tags: ['everyday'] },
  { catId: 'cat-kids', slug: 'girls-block-print-ghagra-set', nameEn: 'Girls Block-Print Lehenga Set', nameBn: 'মেয়েদের ব্লক-প্রিন্ট লেহেঙ্গা সেট', brand: 'Alpona Little', fabric: 'Handloom Cotton', baseBdt: 1850, discountBdt: null, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [3, 6], image: STUDIO_IMAGES.kids, tags: ['festive'] },
  { catId: 'cat-kids', slug: 'kids-soft-denim-dungaree', nameEn: 'Kids Soft Denim Dungaree', nameBn: 'কিডস সফট ডেনিম ডানগারি', brand: 'Alpona Little', fabric: 'Lightweight Chambray Denim', baseBdt: 1450, discountBdt: 1290, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [0, 5], image: STUDIO_IMAGES.kids, tags: ['new'] },
  { catId: 'cat-kids', slug: 'kids-cotton-sleepwear-co-ord', nameEn: 'Kids Breathable Sleepwear Co-ord', nameBn: 'কিডস কটন স্লিপওয়্যার সেট', brand: 'Alpona Little', fabric: 'Interlock Jersey', baseBdt: 890, discountBdt: null, sizes: ['2Y', '4Y', '6Y', '8Y'], colorIdx: [2, 4], image: STUDIO_IMAGES.kids, tags: ['comfort'] },
  { catId: 'cat-accessories', slug: 'handwoven-jamdani-ornate-orna', nameEn: 'Handwoven Jamdani Dupatta', nameBn: 'হাতে বোনা জামদানি ওড়না', brand: 'Dhaka Loom', fabric: 'Muslin Jamdani', baseBdt: 1650, discountBdt: 1450, sizes: ['Free'], colorIdx: [1, 2], image: STUDIO_IMAGES.womens, tags: ['artisan'] },
  { catId: 'cat-accessories', slug: 'cumilla-khadi-winter-shawl', nameEn: 'Cumilla Khadi Woven Shawl', nameBn: 'কুমিল্লা খাদি শাল', brand: 'Taant Collective', fabric: 'Handspun Khadi', baseBdt: 1890, discountBdt: null, sizes: ['Free'], colorIdx: [5, 3], image: STUDIO_IMAGES.panjabi, tags: ['winter'] },
  { catId: 'cat-accessories', slug: 'leather-minimalist-dhaka-belt', nameEn: 'Full-Grain Leather Belt', nameBn: 'ফুল-গ্রেইন লেদার বেল্ট', brand: 'Alpona Urban', fabric: 'Vegetable-Tanned Leather', baseBdt: 1150, discountBdt: 990, sizes: ['M', 'L'], colorIdx: [5, 6], image: STUDIO_IMAGES.casual, tags: ['essential'] },
  { catId: 'cat-accessories', slug: 'kantha-embroidered-tote-bag', nameEn: 'Kantha Embroidered Canvas Tote', nameBn: 'কাঁথা এমব্রয়ডারি ক্যানভাস টোট ব্যাগ', brand: 'Taant Collective', fabric: 'Heavy Organic Canvas', baseBdt: 950, discountBdt: null, sizes: ['Free'], colorIdx: [2, 1], image: STUDIO_IMAGES.womens, tags: ['artisan'] },
];

const CUSTOMER_NAMES = [
  'Tasnim Akter', 'Rafiqul Islam', 'Nabila Chowdhury', 'Tanvir Ahmed', 'Farzana Yasmin',
  'Imran Hossain', 'Sabina Khatun', 'Shakib Al Mahmud', 'Sadia Afrin', 'Ashraful Alam',
  'Mehedi Hasan', 'Raisa Tabassum', 'Kamrul Hasan', 'Tania Sultana', 'Ariful Islam',
  'Nusrat Fatema', 'Sajid Rahman', 'Jannatul Ferdous', 'Rashedul Karim', 'Moumita Sen',
  'Faisal Mahmud', 'Lamia Islam', 'Zahidul Haque', 'Sumaiya Rahman', 'Nayeem Uddin',
  'Sharmin Akter', 'Tariqul Islam', 'Anika Nawar', 'Hasibul Hasan', 'Maliha Zaman',
];

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function createSeedDatabase(nowIso = '2026-12-14T10:00:00.000Z'): MockDatabase {
  const outlets: Outlet[] = [
    {
      id: 'out-dhn',
      code: 'DHK-DHN',
      invoicePrefix: 'OUT01',
      nameEn: 'Dhaka – Dhanmondi Flagship',
      nameBn: 'ঢাকা – ধানমন্ডি ফ্ল্যাগশিপ',
      division: 'Dhaka',
      district: 'Dhaka',
      address: 'House 42, Road 27, Dhanmondi, Dhaka 1209',
      phone: '01711000101',
      hours: '10:00 AM – 9:30 PM (Daily)',
      isActive: true,
    },
    {
      id: 'out-utr',
      code: 'DHK-UTR',
      invoicePrefix: 'OUT02',
      nameEn: 'Dhaka – Uttara Sector 11',
      nameBn: 'ঢাকা – উত্তরা সেক্টর ১১',
      division: 'Dhaka',
      district: 'Dhaka',
      address: 'Plot 19, Gareeb-e-Newaz Avenue, Uttara, Dhaka 1230',
      phone: '01711000102',
      hours: '10:30 AM – 9:30 PM (Daily)',
      isActive: true,
    },
    {
      id: 'out-ctg',
      code: 'CTG-GEC',
      invoicePrefix: 'OUT03',
      nameEn: 'Chattogram – GEC Circle',
      nameBn: 'চট্টগ্রাম – জিইসি মোড়',
      division: 'Chattogram',
      district: 'Chattogram',
      address: 'Level 2, Equity Centrium, GEC Circle, Chattogram 4000',
      phone: '01711000103',
      hours: '10:30 AM – 9:30 PM (Daily)',
      isActive: true,
    },
  ];

  const users: User[] = [
    {
      id: 'u-admin-1',
      email: 'admin@alpona.bd',
      phone: '01711000001',
      name: 'Farhan Kabir',
      role: Role.Admin,
      outletIds: ['out-dhn', 'out-utr', 'out-ctg'],
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'u-mgr-1',
      email: 'manager.dhaka@alpona.bd',
      phone: '01711000002',
      name: 'Nusrat Jahan',
      role: Role.Manager,
      outletIds: ['out-dhn', 'out-utr'],
      isActive: true,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'u-mgr-2',
      email: 'manager.ctg@alpona.bd',
      phone: '01711000003',
      name: 'Rezaul Karim',
      role: Role.Manager,
      outletIds: ['out-ctg'],
      isActive: true,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'u-sales-1',
      email: 'sales.dhn1@alpona.bd',
      phone: '01711000004',
      name: 'Tariq Hasan',
      role: Role.Sales,
      outletIds: ['out-dhn'],
      isActive: true,
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'u-sales-2',
      email: 'sales.dhn2@alpona.bd',
      phone: '01711000005',
      name: 'Mehnaz Chowdhury',
      role: Role.Sales,
      outletIds: ['out-dhn'],
      isActive: true,
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'u-sales-3',
      email: 'sales.utr1@alpona.bd',
      phone: '01711000006',
      name: 'Sajib Ahmed',
      role: Role.Sales,
      outletIds: ['out-utr'],
      isActive: true,
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'u-sales-4',
      email: 'sales.utr2@alpona.bd',
      phone: '01711000007',
      name: 'Roksana Begum',
      role: Role.Sales,
      outletIds: ['out-utr'],
      isActive: true,
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'u-sales-5',
      email: 'sales.ctg1@alpona.bd',
      phone: '01711000008',
      name: 'Noman Chowdhury',
      role: Role.Sales,
      outletIds: ['out-ctg'],
      isActive: true,
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'u-cust-1',
      email: 'customer@alpona.bd',
      phone: '01711998877',
      name: 'Tasnim Akter',
      role: Role.Customer,
      outletIds: [],
      isActive: true,
      createdAt: '2026-01-04T00:00:00.000Z',
    },
  ];

  const credentials: SeededCredential[] = [
    { userId: 'u-admin-1', email: 'admin@alpona.bd', password: 'password123', role: Role.Admin, label: 'Admin (All Outlets)', outletSummary: 'Dhanmondi · Uttara · Chattogram' },
    { userId: 'u-mgr-1', email: 'manager.dhaka@alpona.bd', password: 'password123', role: Role.Manager, label: 'Dhaka Manager', outletSummary: 'Dhanmondi · Uttara' },
    { userId: 'u-mgr-2', email: 'manager.ctg@alpona.bd', password: 'password123', role: Role.Manager, label: 'Chattogram Manager', outletSummary: 'Chattogram – GEC' },
    { userId: 'u-sales-1', email: 'sales.dhn1@alpona.bd', password: 'password123', role: Role.Sales, label: 'Sales (Dhanmondi)', outletSummary: 'Dhanmondi Only' },
    { userId: 'u-sales-3', email: 'sales.utr1@alpona.bd', password: 'password123', role: Role.Sales, label: 'Sales (Uttara)', outletSummary: 'Uttara Only' },
    { userId: 'u-cust-1', email: 'customer@alpona.bd', password: 'password123', role: Role.Customer, label: 'Customer Account', outletSummary: 'Own Orders Only' },
  ];

  const categories: Category[] = [
    { id: 'cat-men', parentId: null, slug: 'men', nameEn: 'Men', nameBn: 'পুরুষ', sortOrder: 1 },
    { id: 'cat-women', parentId: null, slug: 'women', nameEn: 'Women', nameBn: 'নারী', sortOrder: 2 },
    { id: 'cat-kids', parentId: null, slug: 'kids', nameEn: 'Kids', nameBn: 'শিশু', sortOrder: 3 },
    { id: 'cat-panjabi', parentId: 'cat-men', slug: 'panjabi', nameEn: 'Panjabi', nameBn: 'পাঞ্জাবি', sortOrder: 4 },
    { id: 'cat-shirts', parentId: 'cat-men', slug: 'shirts', nameEn: 'Shirts', nameBn: 'শার্ট', sortOrder: 5 },
    { id: 'cat-tshirts', parentId: 'cat-men', slug: 't-shirts', nameEn: 'T-Shirts', nameBn: 'টি-শার্ট', sortOrder: 6 },
    { id: 'cat-jeans', parentId: 'cat-men', slug: 'jeans', nameEn: 'Jeans & Chinos', nameBn: 'জিন্স ও চিনো', sortOrder: 7 },
    { id: 'cat-sarees', parentId: 'cat-women', slug: 'sarees', nameEn: 'Sarees', nameBn: 'শাড়ি', sortOrder: 8 },
    { id: 'cat-kurtis', parentId: 'cat-women', slug: 'kurtis', nameEn: 'Kurtis', nameBn: 'কুর্তি', sortOrder: 9 },
    { id: 'cat-threepiece', parentId: 'cat-women', slug: 'three-piece', nameEn: 'Three-Piece', nameBn: 'থ্রি-পিস', sortOrder: 10 },
    { id: 'cat-accessories', parentId: 'cat-women', slug: 'accessories', nameEn: 'Accessories', nameBn: 'অনুষঙ্গ', sortOrder: 11 },
  ];

  const products: Product[] = [];
  const productImages: ProductImage[] = [];
  const variants: Variant[] = [];
  const inventory: InventoryItem[] = [];

  PRODUCT_SPECS.forEach((spec, idx) => {
    const productId = `prod-${String(idx + 1).padStart(3, '0')}`;
    const createdDate = new Date(Date.parse(nowIso) - (60 - idx) * 86400000).toISOString();
    products.push({
      id: productId,
      categoryId: spec.catId,
      slug: spec.slug,
      nameEn: spec.nameEn,
      nameBn: spec.nameBn,
      brand: spec.brand,
      fabric: spec.fabric,
      descriptionEn: `Crafted in small batches from ${spec.fabric.toLowerCase()} for breathable all-day comfort across Dhaka and Chattogram weather.`,
      descriptionBn: `${spec.fabric} দিয়ে তৈরি আরামদায়ক ও টেকসই পোশাক।`,
      basePricePoisha: toPoisha(spec.baseBdt),
      discountPricePoisha: spec.discountBdt ? toPoisha(spec.discountBdt) : null,
      rating:
        idx === 0 || idx === 15 || idx === 30
          ? 4.9
          : idx === 11
            ? 4.8
            : Number((4.3 + deterministicRand(idx + 7) * 0.4).toFixed(1)),
      tags: spec.tags,
      isPublished: true,
      createdAt: createdDate,
    });

    spec.colorIdx.forEach((cIdx, cPos) => {
      const color = COLORS[cIdx];
      productImages.push({
        id: `img-${productId}-${cPos}`,
        productId,
        colorName: color.name,
        colorHex: color.hex,
        url: spec.image,
        altText: `${spec.nameEn} in ${color.name}`,
        sortOrder: cPos,
      });

      spec.sizes.forEach((size, sPos) => {
        const variantId = `var-${productId}-${color.name.toLowerCase()}-${size.toLowerCase()}`;
        const sku = `ALP-${String(idx + 1).padStart(2, '0')}-${color.name.slice(0, 3).toUpperCase()}-${size.toUpperCase()}`;
        const effectiveBdt = spec.discountBdt ?? spec.baseBdt;
        variants.push({
          id: variantId,
          productId,
          sku,
          colorName: color.name,
          colorHex: color.hex,
          size,
          priceOverridePoisha: null,
          costPoisha: toPoisha(Math.round(effectiveBdt * 0.58)),
        });

        outlets.forEach((outlet, oPos) => {
          const seedVal = idx * 31 + cPos * 17 + sPos * 13 + oPos * 7;
          // Deliberately make some secondary color/size combos out of stock or low stock
          const isDeliberateZero = cPos === 1 && sPos === spec.sizes.length - 1 && idx % 2 === 0;
          const onHand = isDeliberateZero ? 0 : 2 + Math.floor(deterministicRand(seedVal) * 14);
          inventory.push({
            variantId,
            outletId: outlet.id,
            onHand,
            reserved: 0,
            reorderLevel: 3,
            updatedAt: nowIso,
          });
        });
      });
    });
  });

  const customers: Customer[] = CUSTOMER_NAMES.map((name, idx) => {
    const num = String(1711998800 + idx).slice(-8);
    const isCodRisk = idx === 4 || idx === 11;
    const isBlocked = idx === 19;
    return {
      id: `cust-${String(idx + 1).padStart(3, '0')}`,
      userId: idx === 0 ? 'u-cust-1' : null,
      name,
      phone: idx === 0 ? '01711998877' : `017${num}`,
      email: idx < 12 ? `${name.toLowerCase().replace(/[^a-z]/g, '.')}@example.bd` : null,
      tags: idx < 5 ? ['VIP', 'Repeat'] : isCodRisk ? ['COD-Watch'] : ['F-Commerce'],
      notes: isCodRisk
        ? 'Multiple uncollected COD parcels in prior quarters.'
        : isBlocked
          ? 'Blocked due to repeated abusive returns.'
          : '',
      codFailedCount: isCodRisk ? 3 : idx % 5 === 0 ? 1 : 0,
      isBlocked,
      blockReason: isBlocked ? 'Abusive return policy violations' : null,
      lifetimeValuePoisha: 0,
      createdAt: new Date(Date.parse(nowIso) - (95 - idx) * 86400000).toISOString(),
    };
  });

  const addresses: CustomerAddress[] = customers.map((c, idx) => ({
    id: `addr-${c.id}`,
    customerId: c.id,
    label: 'Home',
    division: idx % 3 === 2 ? 'Chattogram' : 'Dhaka',
    district: idx % 3 === 2 ? 'Chattogram' : 'Dhaka',
    upazila: idx % 3 === 2 ? 'GEC / Panchlaish' : idx % 2 === 0 ? 'Dhanmondi' : 'Uttara',
    streetLine: `House ${10 + idx}, Road ${2 + (idx % 12)}`,
    isDefault: true,
  }));

  const deliveryZones: DeliveryZone[] = [
    {
      id: 'zone-dhaka',
      code: 'INSIDE_DHAKA',
      nameEn: 'Inside Dhaka (24–48h)',
      nameBn: 'ঢাকার ভেতরে (২৪–৪৮ ঘণ্টা)',
      feePoisha: toPoisha(60),
      freeAbovePoisha: toPoisha(3500),
    },
    {
      id: 'zone-outside',
      code: 'OUTSIDE_DHAKA',
      nameEn: 'Outside Dhaka Courier (2–4d)',
      nameBn: 'ঢাকার বাইরে কুরিয়ার (২–৪ দিন)',
      feePoisha: toPoisha(120),
      freeAbovePoisha: toPoisha(5000),
    },
    {
      id: 'zone-pickup',
      code: 'OUTLET_PICKUP',
      nameEn: 'Pickup from Outlet (2h Ready)',
      nameBn: 'আউটলেট থেকে সংগ্রহ (২ ঘণ্টায় প্রস্তুত)',
      feePoisha: 0,
      freeAbovePoisha: null,
    },
  ];

  const coupons: Coupon[] = [
    {
      id: 'cpn-eid15',
      code: 'EID15',
      discountType: 'percent',
      discountValue: 15,
      minCartPoisha: toPoisha(2000),
      categoryId: null,
      maxUses: 500,
      usedCount: 64,
      expiresAt: '2027-06-01T00:00:00.000Z',
      isActive: true,
    },
    {
      id: 'cpn-dhaka100',
      code: 'DHAKA100',
      discountType: 'fixed_poisha',
      discountValue: toPoisha(100),
      minCartPoisha: toPoisha(1200),
      categoryId: null,
      maxUses: 1000,
      usedCount: 112,
      expiresAt: '2027-06-01T00:00:00.000Z',
      isActive: true,
    },
  ];

  const campaigns: Campaign[] = [
    {
      id: 'cmp-eid-promo',
      nameEn: 'Eid Collection Launch',
      nameBn: 'ঈদ সংগ্রহ lanzamiento',
      descriptionEn: 'Celebrate Eid with our new festive collection.',
      descriptionBn: 'ঈদ উদযাপন করুন আমাদের নতুন উৎসব সংগ্রহ দিয়ে।',
      imageUrl: '/src/assets/images/hero_alpona_atelier_1797252664271.jpg',
      ctaText: 'Shop Eid Collection',
      ctaUrl: '/shop?category=panjabi',
      startDate: '2026-01-01T00:00:00.000Z',
      endDate: '2027-12-31T23:59:59.000Z',
      displayPriority: 10,
      displayFrequency: 'once_per_day',
      autoplayEnabled: true,
      autoplayInterval: 5000,
      status: 'published',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'cmp-winter-sale',
      nameEn: 'Winter Clearance',
      nameBn: 'শীতকালীন ক্লিয়ারেন্স',
      descriptionEn: 'Up to 40% off winter styles.',
      imageUrl: '/src/assets/images/hero_alpona_atelier_1797252664271.jpg',
      ctaText: 'Shop Sale',
      ctaUrl: '/shop?sale=true',
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2027-02-28T23:59:59.000Z',
      displayPriority: 5,
      displayFrequency: 'every_visit',
      autoplayEnabled: false,
      autoplayInterval: 5000,
      status: 'published',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  const channels = [
    OrderChannel.Web,
    OrderChannel.Pos,
    OrderChannel.Facebook,
    OrderChannel.Whatsapp,
    OrderChannel.Instagram,
    OrderChannel.Phone,
  ];
  const providers = [PaymentProviderCode.Bkash, PaymentProviderCode.SslCommerz, PaymentProviderCode.Cod];

  const orders: Order[] = [];
  const payments: PaymentAttempt[] = [];
  const invoices: Invoice[] = [];
  const shipments: Shipment[] = [];
  const stockMovements: StockMovement[] = [];

  for (let i = 0; i < 120; i++) {
    const daysAgo = Math.floor((i / 120) * 89);
    const createdAt = new Date(Date.parse(nowIso) - daysAgo * 86400000 - (i % 9) * 3600000).toISOString();
    const outlet = outlets[i % outlets.length];
    const customer = customers[i % customers.length];
    const addr = addresses[i % addresses.length];
    const channel = channels[(i + Math.floor(i / outlets.length)) % channels.length];
    const paymentMethod = providers[(i + 1) % providers.length];
    const staffForOutlet = users.find((u) => u.role === Role.Sales && u.outletIds.includes(outlet.id)) ?? null;

    const variant = variants[(i * 7) % variants.length];
    const parentProd = products.find((p) => p.id === variant.productId) ?? products[0];
    const unitPricePoisha = variant.priceOverridePoisha ?? parentProd.discountPricePoisha ?? parentProd.basePricePoisha;
    const qty = 1 + (i % 2);
    const lineTotal = calculateLineTotalPoisha(unitPricePoisha, qty);
    const discountPoisha = i % 5 === 0 ? Math.round(lineTotal * 0.1) : 0;
    const isPickup = channel === OrderChannel.Pos || i % 7 === 0;
    const zone = isPickup ? deliveryZones[2] : addr.division === 'Dhaka' ? deliveryZones[0] : deliveryZones[1];
    const totals = calculateOrderTotals({
      lineTotalsPoisha: [lineTotal],
      discountPoisha,
      vatRatePercent: 7.5,
      deliveryFeePoisha: zone.feePoisha,
    });

    const isCancelled = i % 19 === 0;
    const isFailedOnline = !isCancelled && paymentMethod !== PaymentProviderCode.Cod && i % 15 === 0;
    const fulfillmentStatus = isCancelled
      ? OrderFulfillmentStatus.Cancelled
      : isFailedOnline
        ? OrderFulfillmentStatus.Pending
        : daysAgo > 5
          ? OrderFulfillmentStatus.Delivered
          : daysAgo > 2
            ? OrderFulfillmentStatus.Shipped
            : OrderFulfillmentStatus.Confirmed;

    const paymentStatus = isCancelled
      ? OrderPaymentStatus.Cancelled
      : isFailedOnline
        ? OrderPaymentStatus.PaymentFailed
        : paymentMethod === PaymentProviderCode.Cod && fulfillmentStatus !== OrderFulfillmentStatus.Delivered
          ? OrderPaymentStatus.CodPending
          : OrderPaymentStatus.Paid;

    const orderId = `ord-hist-${String(i + 1).padStart(4, '0')}`;
    const orderNumber = `ALP-2026-${String(1000 + i + 1)}`;

    orders.push({
      id: orderId,
      orderNumber,
      idempotencyKey: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      outletId: outlet.id,
      customerId: customer.id,
      staffId: channel === OrderChannel.Web ? null : staffForOutlet?.id ?? null,
      channel,
      utmSource: channel === OrderChannel.Facebook ? 'fb_retargeting' : channel === OrderChannel.Instagram ? 'ig_story' : null,
      deliveryMethod: isPickup ? DeliveryMethod.OutletPickup : DeliveryMethod.HomeDelivery,
      deliveryZoneId: zone.id,
      shippingAddress: {
        recipientName: customer.name,
        phone: customer.phone,
        division: addr.division,
        district: addr.district,
        upazila: addr.upazila,
        streetLine: addr.streetLine,
      },
      deliveryNotes: '',
      paymentMethod,
      paymentStatus,
      fulfillmentStatus,
      subtotalPoisha: totals.subtotalPoisha,
      discountPoisha: totals.discountPoisha,
      vatPoisha: totals.vatPoisha,
      deliveryFeePoisha: totals.deliveryFeePoisha,
      grandTotalPoisha: totals.grandTotalPoisha,
      couponCode: discountPoisha > 0 ? 'EID15' : null,
      reservationExpiresAt: null,
      items: [
        {
          id: `oi-${orderId}-1`,
          orderId,
          variantId: variant.id,
          sku: variant.sku,
          productName: parentProd.nameEn,
          colorName: variant.colorName,
          size: variant.size,
          qty,
          unitPricePoisha,
          lineTotalPoisha: lineTotal,
        },
      ],
      createdAt,
      updatedAt: createdAt,
    });

    if (paymentStatus === OrderPaymentStatus.Paid) {
      customer.lifetimeValuePoisha += totals.grandTotalPoisha;
    }

    payments.push({
      id: `pay-${orderId}-1`,
      orderId,
      provider: paymentMethod,
      attemptStatus: isFailedOnline
        ? PaymentAttemptStatus.Failed
        : paymentStatus === OrderPaymentStatus.Paid
          ? PaymentAttemptStatus.Success
          : PaymentAttemptStatus.Pending,
      amountPoisha: totals.grandTotalPoisha,
      gatewayPaymentId: paymentMethod === PaymentProviderCode.Cod ? null : `GW-${10000 + i}`,
      trxId: paymentStatus === OrderPaymentStatus.Paid && paymentMethod !== PaymentProviderCode.Cod ? `TRX-${2026000 + i}` : null,
      failureReason: isFailedOnline ? 'Insufficient balance in wallet' : null,
      createdAt,
      updatedAt: createdAt,
    });

    if (!isCancelled && !isFailedOnline) {
      invoices.push({
        id: `inv-${orderId}`,
        invoiceNumber: `${outlet.invoicePrefix}-2026-${String(i + 1).padStart(6, '0')}`,
        orderId,
        outletId: outlet.id,
        issuedAt: createdAt,
        subtotalPoisha: totals.subtotalPoisha,
        discountPoisha: totals.discountPoisha,
        vatPoisha: totals.vatPoisha,
        deliveryFeePoisha: totals.deliveryFeePoisha,
        grandTotalPoisha: totals.grandTotalPoisha,
      });

      if (!isPickup) {
        const partner = i % 3 === 0 ? CourierPartner.Pathao : i % 3 === 1 ? CourierPartner.Steadfast : CourierPartner.Redx;
        shipments.push({
          id: `ship-${orderId}`,
          orderId,
          courierPartner: partner,
          consignmentId: `${partner.toUpperCase()}-${50000 + i}`,
          trackingStatus: fulfillmentStatus === OrderFulfillmentStatus.Delivered ? 'Delivered' : 'In Transit',
          codAmountPoisha: paymentMethod === PaymentProviderCode.Cod ? totals.grandTotalPoisha : 0,
          codReconciled: fulfillmentStatus === OrderFulfillmentStatus.Delivered,
          createdAt,
        });
      }
    }

    if (i < 24) {
      stockMovements.push({
        id: `mov-hist-${i + 1}`,
        variantId: variant.id,
        outletId: outlet.id,
        beforeOnHand: 10,
        delta: -qty,
        afterOnHand: 10 - qty,
        reason: 'sale',
        referenceType: 'order',
        referenceId: orderId,
        actorId: staffForOutlet?.id ?? null,
        createdAt,
      });
    }
  }

  const stockTransfers: StockTransfer[] = [
    {
      id: 'trf-001',
      transferNumber: 'TRF-2026-001',
      fromOutletId: 'out-dhn',
      toOutletId: 'out-utr',
      status: StockTransferStatus.Requested,
      items: [{ variantId: variants[0].id, qty: 3 }],
      notes: 'Uttara weekend Eid rush replenishment',
      requestedBy: 'u-mgr-1',
      approvedBy: null,
      receivedBy: null,
      createdAt: new Date(Date.parse(nowIso) - 86400000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 86400000).toISOString(),
    },
    {
      id: 'trf-002',
      transferNumber: 'TRF-2026-002',
      fromOutletId: 'out-dhn',
      toOutletId: 'out-ctg',
      status: StockTransferStatus.InTransit,
      items: [{ variantId: variants[4].id, qty: 4 }],
      notes: 'Chattogram GEC size M restock via Pathao cargo',
      requestedBy: 'u-mgr-2',
      approvedBy: 'u-admin-1',
      receivedBy: null,
      createdAt: new Date(Date.parse(nowIso) - 2 * 86400000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 86400000).toISOString(),
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'aud-001',
      actorId: 'u-admin-1',
      actorRole: Role.Admin,
      outletId: null,
      action: 'settings:vat:update',
      entityType: 'settings',
      entityId: 'global',
      beforeSummary: 'VAT 5.0%',
      afterSummary: 'VAT 7.5%',
      createdAt: new Date(Date.parse(nowIso) - 5 * 86400000).toISOString(),
    },
    {
      id: 'aud-002',
      actorId: 'u-mgr-1',
      actorRole: Role.Manager,
      outletId: 'out-dhn',
      action: 'customer:block',
      entityType: 'customer',
      entityId: 'cust-020',
      beforeSummary: 'isBlocked=false',
      afterSummary: 'isBlocked=true (Abusive return policy violations)',
      createdAt: new Date(Date.parse(nowIso) - 3 * 86400000).toISOString(),
    },
  ];

  const contactMessages: ContactMessage[] = [
    {
      id: 'msg-001',
      name: 'Sadia Afrin',
      email: 'sadia.afrin@example.com',
      phone: '01712345601',
      subject: 'Exchange request — emerald kurti',
      message:
        'I purchased an emerald jamdani kurti from the Dhanmondi outlet yesterday. The size is a little small — can I exchange it for the next size up this weekend?',
      branchId: 'out-dhn',
      status: 'NEW',
      assignedTo: null,
      adminNotes: null,
      createdAt: new Date(Date.parse(nowIso) - 2 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 2 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'msg-002',
      name: 'Imran Hossain',
      email: 'imran.hossain@example.com',
      phone: '01812345602',
      subject: 'Bulk order for corporate gifts',
      message:
        'We are looking for 40 handloom panjabis for a corporate event next month. Could your team share bulk pricing and lead time?',
      branchId: 'out-dhn',
      status: 'IN_PROGRESS',
      assignedTo: 'u-sales-1',
      adminNotes: 'Requested size breakdown from the customer. Follow up on Sunday.',
      createdAt: new Date(Date.parse(nowIso) - 26 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 4 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'msg-003',
      name: 'Farzana Yasmin',
      email: 'farzana.yasmin@example.com',
      phone: '01912345603',
      subject: 'Store pickup availability',
      message:
        'Is the navy jamdani cotton panjabi available for pickup at the Uttara outlet today? I need it before 6 pm.',
      branchId: 'out-utr',
      status: 'NEW',
      assignedTo: null,
      adminNotes: null,
      createdAt: new Date(Date.parse(nowIso) - 30 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 30 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'msg-004',
      name: 'Rafiqul Islam',
      email: 'rafiqul.islam@example.com',
      phone: '01612345604',
      subject: 'Chattogram outlet pickup confirmed',
      message:
        'Thank you for confirming that my online order can be collected from the Chattogram GEC outlet. I will collect it on Friday.',
      branchId: 'out-ctg',
      status: 'RESOLVED',
      assignedTo: 'u-mgr-2',
      adminNotes: 'Order held at the counter until Friday evening.',
      createdAt: new Date(Date.parse(nowIso) - 3 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'msg-005',
      name: 'Anonymous Website Visitor',
      email: 'hello.from.web@example.com',
      phone: '01512345605',
      subject: 'Product care question',
      message:
        'How should I wash a handloom cotton saree to keep the colours from fading? The care label is not very detailed.',
      branchId: null,
      status: 'NEW',
      assignedTo: null,
      adminNotes: null,
      createdAt: new Date(Date.parse(nowIso) - 5 * 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(Date.parse(nowIso) - 5 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ];

  const socialAgo = (minutes: number) =>
    new Date(Date.parse(nowIso) - minutes * 60 * 1000).toISOString();

  const socialAccounts: SocialAccount[] = [
    {
      id: 'sacc-fb',
      provider: 'META',
      platform: 'FACEBOOK_PAGE',
      name: 'Alpona — Facebook Page (mock)',
      externalId: 'page-alpona-mock',
      username: null,
      status: 'CONNECTED',
      tokenSource: 'MOCK',
      connectedAt: socialAgo(60 * 24 * 30),
      updatedAt: socialAgo(30),
    },
    {
      id: 'sacc-ig',
      provider: 'META',
      platform: 'INSTAGRAM',
      name: 'alpona.bd',
      externalId: 'ig-alpona-mock',
      username: 'alpona.bd',
      status: 'CONNECTED',
      tokenSource: 'MOCK',
      connectedAt: socialAgo(60 * 24 * 21),
      updatedAt: socialAgo(30),
    },
    {
      id: 'sacc-wa',
      provider: 'META',
      platform: 'WHATSAPP',
      name: 'Alpona Care (WhatsApp mock)',
      externalId: 'wa-alpona-mock',
      username: null,
      status: 'CONNECTED',
      tokenSource: 'MOCK',
      connectedAt: socialAgo(60 * 24 * 14),
      updatedAt: socialAgo(30),
    },
  ];

  const socialConversations: SocialConversation[] = [
    {
      id: 'conv-fb-001',
      channel: 'FACEBOOK_COMMENT',
      customerName: 'Nadia Rahman',
      subject: 'Facebook post comment',
      message: 'Is the navy jamdani panjabi available in size L? Price please.',
      postUrl: 'https://facebook.com/alpona/posts/1001',
      status: 'NEW',
      assignedTo: null,
      assignedToName: null,
      accountId: 'sacc-fb',
      accountName: 'Alpona — Facebook Page (mock)',
      externalThreadId: 'post-1001',
      externalUserId: 'fb-user-1001',
      customerHandle: null,
      source: 'META_WEBHOOK',
      lastMessageAt: socialAgo(22),
      lastMessagePreview: 'Is the navy jamdani panjabi available in size L? Price please.',
      lastReplyAt: null,
      awaitingReply: true,
      createdAt: socialAgo(25),
      updatedAt: socialAgo(22),
    },
    {
      id: 'conv-msg-001',
      channel: 'MESSENGER',
      customerName: 'Tanvir Ahmed',
      subject: 'Messenger conversation',
      message: 'Do you deliver to Sylhet? I need it before Eid.',
      postUrl: null,
      status: 'IN_PROGRESS',
      assignedTo: 'u-sales-1',
      assignedToName: null,
      accountId: 'sacc-fb',
      accountName: 'Alpona — Facebook Page (mock)',
      externalThreadId: 'psid-2001',
      externalUserId: 'psid-2001',
      customerHandle: null,
      source: 'META_WEBHOOK',
      lastMessageAt: socialAgo(70),
      lastMessagePreview: 'Yes, we deliver nationwide — Sylhet usually takes 2 days.',
      lastReplyAt: socialAgo(70),
      awaitingReply: false,
      createdAt: socialAgo(95),
      updatedAt: socialAgo(70),
    },
    {
      id: 'conv-ig-001',
      channel: 'INSTAGRAM_COMMENT',
      customerName: '@sadia.styles',
      subject: 'Instagram comment',
      message: 'What is the fabric of the emerald kurti? 😍',
      postUrl: 'https://instagram.com/p/CxAlpona01/',
      status: 'NEW',
      assignedTo: null,
      assignedToName: null,
      accountId: 'sacc-ig',
      accountName: 'alpona.bd',
      externalThreadId: 'ig-media-3001',
      externalUserId: 'ig-user-3001',
      customerHandle: '@sadia.styles',
      source: 'META_WEBHOOK',
      lastMessageAt: socialAgo(40),
      lastMessagePreview: 'What is the fabric of the emerald kurti? 😍',
      lastReplyAt: null,
      awaitingReply: true,
      createdAt: socialAgo(40),
      updatedAt: socialAgo(40),
    },
    {
      id: 'conv-ig-002',
      channel: 'INSTAGRAM_DM',
      customerName: '@farhan.k',
      subject: 'Instagram direct message',
      message: 'Can I get the size chart for the denim jacket?',
      postUrl: null,
      status: 'IN_PROGRESS',
      assignedTo: 'u-sales-1',
      assignedToName: null,
      accountId: 'sacc-ig',
      accountName: 'alpona.bd',
      externalThreadId: 'igsid-3002',
      externalUserId: 'igsid-3002',
      customerHandle: '@farhan.k',
      source: 'META_WEBHOOK',
      lastMessageAt: socialAgo(180),
      lastMessagePreview: 'Can I get the size chart for the denim jacket?',
      lastReplyAt: null,
      awaitingReply: true,
      createdAt: socialAgo(180),
      updatedAt: socialAgo(180),
    },
    {
      id: 'conv-wa-001',
      channel: 'WHATSAPP',
      customerName: 'Rumana Islam',
      subject: 'WhatsApp conversation',
      message: 'Is the handloom khadi panjabi in stock at Dhanmondi?',
      postUrl: null,
      status: 'NEW',
      assignedTo: null,
      assignedToName: null,
      accountId: 'sacc-wa',
      accountName: 'Alpona Care (WhatsApp mock)',
      externalThreadId: '8801712345678',
      externalUserId: '8801712345678',
      customerHandle: '+8801712345678',
      source: 'META_WEBHOOK',
      lastMessageAt: socialAgo(12),
      lastMessagePreview: 'Is the handloom khadi panjabi in stock at Dhanmondi?',
      lastReplyAt: null,
      awaitingReply: true,
      createdAt: socialAgo(12),
      updatedAt: socialAgo(12),
    },
    {
      id: 'conv-man-001',
      channel: 'WHATSAPP',
      customerName: 'Rezaul Karim',
      subject: 'Store pickup question',
      message: 'Can I collect my order from Gulshan outlet tomorrow morning?',
      postUrl: null,
      status: 'RESOLVED',
      assignedTo: 'u-mgr-1',
      assignedToName: null,
      accountId: null,
      accountName: null,
      externalThreadId: null,
      externalUserId: null,
      customerHandle: '+8801811223344',
      source: 'MANUAL',
      lastMessageAt: socialAgo(60 * 20),
      lastMessagePreview: 'Confirmed — your order will be held at the Gulshan counter.',
      lastReplyAt: socialAgo(60 * 20),
      awaitingReply: false,
      createdAt: socialAgo(60 * 26),
      updatedAt: socialAgo(60 * 20),
    },
    {
      id: 'conv-yt-001',
      channel: 'YOUTUBE',
      customerName: 'Alpona YouTube Viewer',
      subject: 'YouTube comment',
      message: 'Where can I find the care guide for cotton sarees?',
      postUrl: 'https://youtube.com/watch?v=alpona-care',
      status: 'NEW',
      assignedTo: null,
      assignedToName: null,
      accountId: null,
      accountName: null,
      externalThreadId: null,
      externalUserId: null,
      customerHandle: '@loomlover',
      source: 'MANUAL',
      lastMessageAt: socialAgo(60 * 5),
      lastMessagePreview: 'Where can I find the care guide for cotton sarees?',
      lastReplyAt: null,
      awaitingReply: true,
      createdAt: socialAgo(60 * 5),
      updatedAt: socialAgo(60 * 5),
    },
  ];

  const socialMessages: SocialMessage[] = [
    {
      id: 'smsg-fb-001-1',
      conversationId: 'conv-fb-001',
      direction: 'INBOUND',
      senderName: 'Nadia Rahman',
      senderExternalId: 'fb-user-1001',
      body: 'Is the navy jamdani panjabi available in size L? Price please.',
      attachmentUrl: null,
      externalId: 'fb-cmt-1001',
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(25),
    },
    {
      id: 'smsg-msg-001-1',
      conversationId: 'conv-msg-001',
      direction: 'INBOUND',
      senderName: 'Tanvir Ahmed',
      senderExternalId: 'psid-2001',
      body: 'Do you deliver to Sylhet? I need it before Eid.',
      attachmentUrl: null,
      externalId: 'mid-2001',
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(95),
    },
    {
      id: 'smsg-msg-001-2',
      conversationId: 'conv-msg-001',
      direction: 'OUTBOUND',
      senderName: null,
      senderExternalId: null,
      body: 'Yes, we deliver nationwide — Sylhet usually takes 2 days. Which panjabi are you interested in?',
      attachmentUrl: null,
      externalId: null,
      providerMessageId: 'mid-2001-reply',
      status: 'SENT',
      errorMessage: null,
      authorId: 'u-sales-1',
      authorName: 'Rafiq Hasan',
      createdAt: socialAgo(70),
    },
    {
      id: 'smsg-ig-001-1',
      conversationId: 'conv-ig-001',
      direction: 'INBOUND',
      senderName: '@sadia.styles',
      senderExternalId: 'ig-user-3001',
      body: 'What is the fabric of the emerald kurti? 😍',
      attachmentUrl: null,
      externalId: 'ig-cmt-3001',
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(40),
    },
    {
      id: 'smsg-ig-002-1',
      conversationId: 'conv-ig-002',
      direction: 'INBOUND',
      senderName: '@farhan.k',
      senderExternalId: 'igsid-3002',
      body: 'Can I get the size chart for the denim jacket?',
      attachmentUrl: null,
      externalId: 'ig-mid-3002',
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(180),
    },
    {
      id: 'smsg-wa-001-1',
      conversationId: 'conv-wa-001',
      direction: 'INBOUND',
      senderName: 'Rumana Islam',
      senderExternalId: '8801712345678',
      body: 'Is the handloom khadi panjabi in stock at Dhanmondi?',
      attachmentUrl: null,
      externalId: 'wamid.mock.1001',
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(12),
    },
    {
      id: 'smsg-man-001-1',
      conversationId: 'conv-man-001',
      direction: 'INBOUND',
      senderName: 'Rezaul Karim',
      senderExternalId: null,
      body: 'Can I collect my order from Gulshan outlet tomorrow morning?',
      attachmentUrl: null,
      externalId: null,
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(60 * 26),
    },
    {
      id: 'smsg-man-001-2',
      conversationId: 'conv-man-001',
      direction: 'OUTBOUND',
      senderName: null,
      senderExternalId: null,
      body: 'Confirmed — your order will be held at the Gulshan counter until 12 pm.',
      attachmentUrl: null,
      externalId: null,
      providerMessageId: null,
      status: 'LOGGED',
      errorMessage: null,
      authorId: 'u-mgr-1',
      authorName: 'Farhana Karim',
      createdAt: socialAgo(60 * 20),
    },
    {
      id: 'smsg-yt-001-1',
      conversationId: 'conv-yt-001',
      direction: 'INBOUND',
      senderName: 'Alpona YouTube Viewer',
      senderExternalId: null,
      body: 'Where can I find the care guide for cotton sarees?',
      attachmentUrl: null,
      externalId: null,
      providerMessageId: null,
      status: 'RECEIVED',
      errorMessage: null,
      authorId: null,
      authorName: null,
      createdAt: socialAgo(60 * 5),
    },
  ];

  const socialNotes: SocialNote[] = [
    {
      id: 'snote-fb-001-1',
      conversationId: 'conv-fb-001',
      authorId: 'u-sales-1',
      authorName: 'Rafiq Hasan',
      note: 'Check Dhanmondi stock for navy L before replying with the link.',
      createdAt: socialAgo(18),
    },
    {
      id: 'snote-msg-001-1',
      conversationId: 'conv-msg-001',
      authorId: 'u-sales-1',
      authorName: 'Rafiq Hasan',
      note: 'Customer is comparing two panjabis for Eid. Send product links and offer COD.',
      createdAt: socialAgo(68),
    },
    {
      id: 'snote-man-001-1',
      conversationId: 'conv-man-001',
      authorId: 'u-mgr-1',
      authorName: 'Farhana Karim',
      note: 'Order held at Gulshan counter; customer will collect before noon.',
      createdAt: socialAgo(60 * 20),
    },
  ];

  const socialTemplates: SocialCannedReply[] = [
    {
      id: 'stpl-delivery',
      title: 'Delivery timeline',
      body: 'Thank you for reaching out to Alpona! We deliver nationwide. Dhaka usually arrives in 1-2 days and outside Dhaka in 2-4 days. Which product are you interested in?',
      createdBy: 'u-admin-1',
      createdByName: 'Farhan Kabir',
      createdAt: socialAgo(60 * 24 * 7),
      updatedAt: socialAgo(60 * 24 * 7),
    },
    {
      id: 'stpl-payment',
      title: 'Payment and COD',
      body: 'We accept bKash, Nagad, cards, and cash on delivery. Share your delivery area and we will confirm the total with delivery charge.',
      createdBy: 'u-admin-1',
      createdByName: 'Farhan Kabir',
      createdAt: socialAgo(60 * 24 * 7),
      updatedAt: socialAgo(60 * 24 * 7),
    },
    {
      id: 'stpl-size',
      title: 'Size guidance',
      body: 'Happy to help with sizing! Please share your usual size and the product name, and we will confirm the best fit and available stock.',
      createdBy: 'u-admin-1',
      createdByName: 'Farhan Kabir',
      createdAt: socialAgo(60 * 24 * 7),
      updatedAt: socialAgo(60 * 24 * 7),
    },
  ];

  const notifications: Notification[] = [
    {
      id: 'notif-001',
      outletId: 'out-dhn',
      targetRole: Role.Manager,
      title: 'Low stock alert at Dhanmondi',
      body: '6 variants are at or below reorder threshold.',
      isRead: false,
      createdAt: nowIso,
    },
    {
      id: 'notif-002',
      outletId: 'out-utr',
      targetRole: Role.Manager,
      title: 'Pending transfer TRF-2026-001',
      body: 'Awaiting approval from Dhaka Dhanmondi.',
      isRead: false,
      createdAt: nowIso,
    },
  ];

  const reviews: Review[] = products.slice(0, 3).map((product, idx) => {
    const customer = customers[(idx + 1) % customers.length];
    return {
      id: `rev-seed-${idx + 1}`,
      productId: product.id,
      productName: product.nameEn,
      productNameBn: product.nameBn,
      customerId: customer.id,
      customerName: customer.name,
      rating: idx === 2 ? 4 : 5,
      comment:
        idx === 2
          ? 'Beautiful weave and accurate sizing. Delivery arrived within two days.'
          : 'Rich fabric colour and neat stitching. Very comfortable for all-day wear.',
      photoUrls: [],
      sellerReply:
        idx === 0
          ? 'Thank you for shopping with Alpona! We appreciate your kind words.'
          : undefined,
      isApproved: true,
      verifiedPurchase: true,
      createdAt: new Date(Date.parse(nowIso) - (idx + 2) * 86400000).toISOString(),
    };
  });
  const returnRequests: ReturnRequest[] = [];
  const newsletterSubscribers: NewsletterSubscriber[] = [];
  const loyaltyLedger: LoyaltyEntry[] = [];
  for (const order of orders) {
    if (order.paymentStatus !== OrderPaymentStatus.Paid) continue;
    const points = Math.floor(order.grandTotalPoisha / 10000);
    if (points <= 0) continue;
    loyaltyLedger.push({
      id: `loy-seed-${order.id}`,
      customerId: order.customerId,
      points,
      reason: 'ORDER_PAID',
      orderId: order.id,
      createdAt: order.createdAt,
    });
  }

  return {
    outlets,
    users,
    credentials,
    categories,
    products,
    productImages,
    variants,
    inventory,
    stockMovements,
    stockTransfers,
    customers,
    addresses,
    deliveryZones,
    coupons,
    campaigns,
    orders,
    payments,
    invoices,
    refunds: [],
    shipments,
    auditLogs,
    notifications,
    contactMessages,
    socialAccounts,
    socialConversations,
    socialMessages,
    socialNotes,
    socialTemplates,
    wishlists: [],
    reviews,
    returnRequests,
    newsletterSubscribers,
    loyaltyLedger,
    settings: {
      vatRatePercent: 7.5,
      maxQtyPerVariantPerOrder: 5,
      codFailBlockThreshold: 2,
      reservationTtlMinutes: 15,
      mockLatencyMsMin: 200,
      mockLatencyMsMax: 450,
      failureInjectionRate: 0,
    },
  };
}
