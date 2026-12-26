/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SupportPageSlug } from '../auth-rbac/authHelpers';

export interface BilingualText {
  en: string;
  bn: string;
}

export interface PolicySection {
  heading: BilingualText;
  paragraphs: BilingualText[];
  bullets?: BilingualText[];
}

export interface PolicyDocument {
  slug: Exclude<SupportPageSlug, 'contact' | 'faq'>;
  title: BilingualText;
  subtitle: BilingualText;
  updatedAt: BilingualText;
  sections: PolicySection[];
}

export type FaqCategory = 'orders' | 'payments' | 'returns' | 'outlets';

export interface FaqItem {
  id: string;
  category: FaqCategory;
  question: BilingualText;
  answer: BilingualText;
}

export const SUPPORT_CHANNELS = {
  whatsappDisplay: '+880 1994636030',
  whatsappDigits: '8801994636030',
  email: 'care@alpona.bd',
  facebookHandle: '@alpona.dhaka',
  messengerUsername: 'alpona.dhaka',
  hoursEn: 'Daily, 10:00 AM – 9:30 PM (BST)',
  hoursBn: 'প্রতিদিন, সকাল ১০:০০ – রাত ৯:৩০',
} as const;

export const POLICY_DOCUMENTS: Record<Exclude<SupportPageSlug, 'contact' | 'faq'>, PolicyDocument> = {
  returns: {
    slug: 'returns',
    title: {
      en: '7-Day Size Exchange & Return Policy',
      bn: '৭ দিনের সাইজ পরিবর্তন ও রিটার্ন নীতিমালা',
    },
    subtitle: {
      en: 'Hassle-free exchanges at any of our three city outlets or by doorstep courier pickup.',
      bn: 'আমাদের তিনটি সিটি আউটলেটে অথবা কুরিয়ার পিকআপের মাধ্যমে সহজ সাইজ পরিবর্তন ও রিটার্ন।',
    },
    updatedAt: {
      en: 'Last updated: December 2026',
      bn: 'সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬',
    },
    sections: [
      {
        heading: {
          en: 'Eligibility for Exchange & Returns',
          bn: 'পরিবর্তন ও রিটার্নের যোগ্যতা',
        },
        paragraphs: [
          {
            en: 'We accept size exchanges and returns within 7 calendar days of delivery or outlet pickup.',
            bn: 'ডেলিভারি বা আউটলেট পিকআপের ৭ দিনের মধ্যে সাইজ পরিবর্তন ও রিটার্ন গ্রহণ করা হয়।',
          },
        ],
        bullets: [
          {
            en: 'Items must be unworn, unwashed, and include original hangtags and packaging.',
            bn: 'পণ্যটি অব্যবহৃত, না ধোয়া এবং মূল হ্যাংট্যাগ ও প্যাকেজিংসহ থাকতে হবে।',
          },
          {
            en: 'Present your Alpona Order Number or invoice receipt at the outlet counter.',
            bn: 'আউটলেট কাউন্টারে আলপনা অর্ডার নম্বর অথবা ইনভয়েস রসিদ দেখাতে হবে।',
          },
          {
            en: 'Parcel inspection is available on Cash on Delivery before handing over payment.',
            bn: 'ক্যাশ অন ডেলিভারিতে পেমেন্ট দেওয়ার আগে পার্সেল যাচাই করে নেওয়ার সুবিধা রয়েছে।',
          },
        ],
      },
      {
        heading: {
          en: 'Non-Returnable Items',
          bn: 'যেসব পণ্য ফেরতযোগ্য নয়',
        },
        paragraphs: [
          {
            en: 'For hygiene and craftsmanship reasons, altered garments, custom-hemmed sarees, and worn items cannot be returned unless damaged or incorrect upon arrival.',
            bn: 'স্বাস্থ্যবিধি ও কারিগরি কারণে অল্টার করা পোশাক, কাস্টম হেম করা শাড়ি বা ব্যবহৃত পণ্য ফেরত নেওয়া হয় না (ক্ষতিগ্রস্ত বা ভুল পণ্য ছাড়া)।',
          },
        ],
      },
      {
        heading: {
          en: 'Refund Timeline',
          bn: 'রিফান্ড সময়সীমা',
        },
        paragraphs: [
          {
            en: 'Approved refunds for bKash, Nagad, and card payments are initiated within 3 business days and settle in 5–7 business days depending on your bank or wallet provider.',
            bn: 'অনুমোদিত বিকাশ, নগদ ও কার্ড রিফান্ড ৩ কর্মদিবসের মধ্যে শুরু করা হয় এবং ব্যাংক বা ওয়ালেট অনুযায়ী ৫–৭ কর্মদিবসে জমা হয়।',
          },
        ],
      },
    ],
  },
  shipping: {
    slug: 'shipping',
    title: {
      en: 'Shipping & Delivery Information',
      bn: 'শিপিং ও ডেলিভারি তথ্য',
    },
    subtitle: {
      en: 'Fast delivery inside Dhaka, reliable nationwide couriers, and free 2-hour outlet pickup.',
      bn: 'ঢাকার ভেতরে দ্রুত ডেলিভারি, সারাদেশে কুরিয়ার এবং ২ ঘণ্টায় ফ্রি আউটলেট পিকআপ।',
    },
    updatedAt: {
      en: 'Last updated: December 2026',
      bn: 'সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬',
    },
    sections: [
      {
        heading: {
          en: 'Delivery Zones, Fees & Timelines',
          bn: 'ডেলিভারি এলাকা, চার্জ ও সময়',
        },
        paragraphs: [
          {
            en: 'Delivery charges are calculated automatically in your shopping bag and checkout total based on your selected zone.',
            bn: 'আপনার নির্বাচিত এলাকা অনুযায়ী ডেলিভারি চার্জ শপিং ব্যাগ ও চেকআউটে স্বয়ংক্রিয়ভাবে হিসাব হয়।',
          },
        ],
        bullets: [
          {
            en: 'Inside Dhaka Metro: ৳60 (estimated 24–48 hours). Free on qualifying orders over the shown threshold.',
            bn: 'ঢাকা মেট্রো: ৳৬০ (আনুমানিক ২৪–৪৮ ঘণ্টা)। নির্ধারিত পরিমাণের বেশি অর্ডারে ফ্রি ডেলিভারি।',
          },
          {
            en: 'Outside Dhaka (Nationwide): ৳120 (estimated 2–4 business days via courier partners).',
            bn: 'ঢাকার বাইরে (সারাদেশে): ৳১২০ (কুরিয়ারের মাধ্যমে আনুমানিক ২–৪ কর্মদিবস)।',
          },
          {
            en: 'Outlet Pickup: ৳0 — ready in approximately 2 hours at Dhanmondi, Uttara, or Chattogram GEC.',
            bn: 'আউটলেট পিকআপ: ৳০ — ধানমন্ডি, উত্তরা বা চট্টগ্রাম জিইসি আউটলেটে প্রায় ২ ঘণ্টায় প্রস্তুত।',
          },
        ],
      },
      {
        heading: {
          en: 'Order Tracking & Pre-Dispatch Changes',
          bn: 'অর্ডার ট্র্যাকিং ও পরিবর্তন',
        },
        paragraphs: [
          {
            en: 'You can track every parcel or cancel pre-dispatch orders directly from the Track Order page using your order number and 11-digit mobile number.',
            bn: 'অর্ডার নম্বর ও ১১ ডিজিটের মোবাইল নম্বর ব্যবহার করে অর্ডার ট্র্যাক পৃষ্ঠা থেকেই পার্সেল দেখা বা ডিসপ্যাচের আগে বাতিল করা যায়।',
          },
        ],
      },
    ],
  },
  privacy: {
    slug: 'privacy',
    title: {
      en: 'Privacy Policy',
      bn: 'গোপনীয়তা নীতিমালা',
    },
    subtitle: {
      en: 'How Alpona handles your contact, delivery, and order information responsibly.',
      bn: 'আলপনা কীভাবে আপনার যোগাযোগ, ডেলিভারি ও অর্ডার তথ্য নিরাপদে সংরক্ষণ করে।',
    },
    updatedAt: {
      en: 'Last updated: December 2026',
      bn: 'সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬',
    },
    sections: [
      {
        heading: {
          en: 'Information We Collect',
          bn: 'আমরা যে তথ্য সংগ্রহ করি',
        },
        paragraphs: [
          {
            en: 'We collect only the information needed to fulfill your order: recipient name, Bangladesh mobile number, delivery address, optional email, and order history.',
            bn: 'অর্ডার সম্পন্ন করতে প্রয়োজনীয় তথ্যই আমরা সংগ্রহ করি: গ্রহীতার নাম, মোবাইল নম্বর, ডেলিভারি ঠিকানা, ঐচ্ছিক ইমেইল এবং অর্ডার ইতিহাস।',
          },
        ],
      },
      {
        heading: {
          en: 'Payment Privacy',
          bn: 'পেমেন্ট তথ্যের নিরাপত্তা',
        },
        paragraphs: [
          {
            en: 'Alpona never stores your bKash PIN, Nagad PIN, OTP codes, or full card numbers. Online payments are processed by licensed payment gateways.',
            bn: 'আলপনা কখনোই আপনার বিকাশ/নগদ পিন, ওটিপি বা সম্পূর্ণ কার্ড নম্বর সংরক্ষণ করে না। অনলাইন পেমেন্ট অনুমোদিত গেটওয়ের মাধ্যমে সম্পন্ন হয়।',
          },
        ],
      },
      {
        heading: {
          en: 'Browser Storage in Preview Mode',
          bn: 'প্রিভিউ মোডে ব্রাউজার স্টোরেজ',
        },
        paragraphs: [
          {
            en: 'In this frontend preview, your cart, wishlist, language preference, and recent guest order numbers are saved locally inside your browser so you can keep browsing after reload.',
            bn: 'এই ফ্রন্টএন্ড প্রিভিউতে আপনার ব্যাগ, পছন্দের তালিকা, ভাষা এবং সাম্প্রতিক অর্ডার নম্বর আপনার ব্রাউজারেই লোকালি সংরক্ষিত থাকে।',
          },
        ],
      },
    ],
  },
  terms: {
    slug: 'terms',
    title: {
      en: 'Terms & Conditions',
      bn: 'শর্তাবলি',
    },
    subtitle: {
      en: 'Clear policies governing orders, pricing, outlet pickup, and online purchases.',
      bn: 'অর্ডার, মূল্য, আউটলেট পিকআপ এবং অনলাইন কেনাকাটার সহজ শর্তাবলি।',
    },
    updatedAt: {
      en: 'Last updated: December 2026',
      bn: 'সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬',
    },
    sections: [
      {
        heading: {
          en: 'Pricing, Currency & Availability',
          bn: 'মূল্য, মুদ্রা ও স্টক উপলব্ধতা',
        },
        paragraphs: [
          {
            en: 'All prices are displayed in Bangladeshi Taka (BDT) and reflect applicable VAT (7.5%) and delivery fees clearly at checkout before order confirmation.',
            bn: 'সব মূল্য বাংলাদেশি টাকায় (BDT) প্রদর্শিত এবং চেকআউটে ভ্যাট (৭.৫%) ও ডেলিভারি চার্জ স্পষ্টভাবে দেখানো হয়।',
          },
          {
            en: 'While outlet stock is tracked live, rare concurrent orders may require us to offer an alternate size, color, or immediate cancellation with full refund.',
            bn: 'আউটলেট স্টক লাইভ আপডেট হলেও একসাথে একাধিক অর্ডারের ক্ষেত্রে বিকল্প সাইজ/রঙ বা সম্পূর্ণ রিফান্ডসহ বাতিলের সুবিধা দেওয়া হয়।',
          },
        ],
      },
      {
        heading: {
          en: 'Order Cancellation',
          bn: 'অর্ডার বাতিলকরণ',
        },
        paragraphs: [
          {
            en: 'Orders in Pending, Confirmed, or Packed status can be cancelled online from the Track Order page. Once handed over to a courier, please contact our support team for return guidance.',
            bn: 'Pending, Confirmed বা Packed অবস্থার অর্ডার অর্ডার ট্র্যাক পৃষ্ঠা থেকে অনলাইনে বাতিল করা যাবে। কুরিয়ারে হস্তান্তরিত অর্ডারের জন্য সাপোর্টে যোগাযোগ করুন।',
          },
        ],
      },
    ],
  },
};

export const FAQ_ITEMS: ReadonlyArray<FaqItem> = [
  {
    id: 'faq-guest',
    category: 'orders',
    question: {
      en: 'Do I need an account to place an order?',
      bn: 'অর্ডার করতে কি অ্যাকাউন্ট খোলা বাধ্যতামূলক?',
    },
    answer: {
      en: 'No. Guest checkout is enabled for all customers. Just enter your name, 11-digit BD mobile number, and short delivery address.',
      bn: 'না, অ্যাকাউন্ট ছাড়াই গেস্ট চেকআউট করতে পারবেন। শুধু নাম, ১১ ডিজিটের মোবাইল নম্বর এবং সংক্ষিপ্ত ঠিকানা দিলেই হবে।',
    },
  },
  {
    id: 'faq-delivery-time',
    category: 'orders',
    question: {
      en: 'How long does delivery take inside and outside Dhaka?',
      bn: 'ঢাকার ভেতরে ও বাইরে ডেলিভারিতে কত সময় লাগে?',
    },
    answer: {
      en: 'Inside Dhaka Metro typically arrives within 24–48 hours (৳60). Outside Dhaka nationwide courier orders arrive in 2–4 business days (৳120). Outlet pickup is ready in around 2 hours for free.',
      bn: 'ঢাকা মেট্রোর ভেতরে ২৪–৪৮ ঘণ্টা (৳৬০) এবং ঢাকার বাইরে ২–৪ কর্মদিবস (৳১২০)। আউটলেট পিকআপ সম্পূর্ণ ফ্রি এবং প্রায় ২ ঘণ্টায় প্রস্তুত হয়।',
    },
  },
  {
    id: 'faq-cancel',
    category: 'orders',
    question: {
      en: 'Can I cancel my order after placing it?',
      bn: 'অর্ডার করার পর কি বাতিল করা যাবে?',
    },
    answer: {
      en: 'Yes. Open Track Order, look up your order with the order number and recipient phone, and click Cancel Order anytime before dispatch.',
      bn: 'হ্যাঁ। অর্ডার ট্র্যাক পৃষ্ঠায় অর্ডার নম্বর ও মোবাইল নম্বর দিয়ে খুঁজে ডিসপ্যাচের আগে যেকোনো সময় বাতিল করতে পারবেন।',
    },
  },
  {
    id: 'faq-payments',
    category: 'payments',
    question: {
      en: 'Which payment methods do you accept?',
      bn: 'কোন কোন পেমেন্ট মাধ্যম গ্রহণ করা হয়?',
    },
    answer: {
      en: 'We support Cash on Delivery (COD), bKash, Nagad, and debit/credit cards (Visa, Mastercard, Nexus). In this frontend preview, online gateways run in Test / Sandbox Mode.',
      bn: 'আমরা ক্যাশ অন ডেলিভারি (COD), বিকাশ, নগদ ও কার্ড (ভিসা, মাস্টারকার্ড, নেক্সাস) গ্রহণ করি। এই প্রিভিউতে অনলাইন পেমেন্ট টেস্ট/স্যান্ডবক্স মোডে চলে।',
    },
  },
  {
    id: 'faq-cod-check',
    category: 'payments',
    question: {
      en: 'Can I check the parcel before paying on Cash on Delivery?',
      bn: 'ক্যাশ অন ডেলিভারিতে টাকা দেওয়ার আগে কি পণ্য দেখা যাবে?',
    },
    answer: {
      en: 'Yes. Doorstep parcel inspection is supported in front of the delivery rider across Dhaka and Chattogram.',
      bn: 'হ্যাঁ, ঢাকা ও চট্টগ্রামে ডেলিভারি রাইডারের সামনে পার্সেল যাচাই করে নেওয়ার সুবিধা রয়েছে।',
    },
  },
  {
    id: 'faq-exchange',
    category: 'returns',
    question: {
      en: 'How does the 7-day size exchange work?',
      bn: '৭ দিনের সাইজ পরিবর্তন কীভাবে কাজ করে?',
    },
    answer: {
      en: 'Bring your unworn garment with original tags and order receipt to Dhanmondi, Uttara, or Chattogram GEC outlet within 7 days to swap sizes immediately based on stock.',
      bn: 'অব্যবহৃত পণ্য, মূল হ্যাংট্যাগ এবং অর্ডার রসিদসহ ৭ দিনের মধ্যে ধানমন্ডি, উত্তরা বা চট্টগ্রাম জিইসি আউটলেটে নিয়ে এলে স্টক সাপেক্ষে সাথে সাথে সাইজ পরিবর্তন করা যায়।',
    },
  },
  {
    id: 'faq-pickup',
    category: 'outlets',
    question: {
      en: 'How does 2-hour outlet pickup work?',
      bn: '২ ঘণ্টায় আউটলেট পিকআপ কীভাবে কাজ করে?',
    },
    answer: {
      en: 'Choose Outlet Pickup at checkout, select your nearest branch, and show your order number at the counter once confirmed. There is zero delivery charge.',
      bn: 'চেকআউটে আউটলেট পিকআপ নির্বাচন করে আপনার নিকটস্থ শাখা বেছে নিন এবং নিশ্চিত হলে কাউন্টারে অর্ডার নম্বর দেখিয়ে সংগ্রহ করুন। কোনো ডেলিভারি চার্জ নেই।',
    },
  },
  {
    id: 'faq-sizing',
    category: 'outlets',
    question: {
      en: 'Where can I check chest and length measurements?',
      bn: 'বুক ও লম্বার মাপ কোথায় দেখব?',
    },
    answer: {
      en: 'Open any product page and click Size Guide to toggle measurements in inches or centimeters across Men, Women, and Kids apparel.',
      bn: 'যেকোনো পণ্যের পৃষ্ঠায় গিয়ে সাইজ গাইডে ক্লিক করে ইঞ্চি বা সেন্টিমিটারে মাপ দেখতে পারবেন।',
    },
  },
];
