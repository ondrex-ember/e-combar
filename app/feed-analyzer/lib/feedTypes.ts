// ============================================
// FEED ANALYZER - TYPE DEFINITIONS
// ============================================

export interface ProductFeedItem {
  // === CORE IDENTIFIERS ===
  id: string;
  title: string;
  description: string;
  link: string;
  image_link: string;
  
  // === PRICE & AVAILABILITY ===
  price: string;
  availability: 'in stock' | 'out of stock' | 'preorder' | 'backorder' | '';
  
  // === PRODUCT CATEGORIZATION ===
  brand?: string;
  gtin?: string;
  mpn?: string;
  product_type?: string;
  google_product_category?: string;
  
  // === ADDITIONAL ATTRIBUTES ===
  condition?: 'new' | 'refurbished' | 'used' | '';
  color?: string;
  gender?: 'male' | 'female' | 'unisex' | '';
  material?: string;
  size?: string;
  
  // === VARIANTS ===
  item_group_id?: string;
  additional_image_link?: string;
  
  // === PRICING ===
  sale_price?: string;
  sale_price_effective_date?: string;
  
  // === CUSTOM LABELS ===
  custom_label_0?: string;
  custom_label_1?: string;
  custom_label_2?: string;
  custom_label_3?: string;
  custom_label_4?: string;
  
  // === META ===
  _raw_data?: Record<string, any>;
  _parsing_errors?: string[];
  _quality_score?: number;
}

export interface FeedHealthReport {
  overview: {
    totalProducts: number;
    validProducts: number;
    invalidProducts: number;
    overallScore: number;
    lastAnalyzed: Date;
  };
  
  missingAttributes: {
    critical: {
      missingGTIN: number;
      missingBrand: number;
      missingMPN: number;
      missingImages: number;
      missingIdentifiers: number; // Products without GTIN, MPN, or brand
    };
    recommended: {
      missingDescriptions: number;
      missingCategories: number;
      missingColors: number;
      missingSizes: number;
    };
  };
  
  qualityIssues: {
    titleIssues: {
      tooShort: number;
      tooLong: number;
      missingBrand: number;
    };
    descriptionIssues: {
      tooShort: number;
      missing: number;
    };
    imageIssues: {
      missing: number;
      potentiallyBroken: number; // URLs that don't look valid
    };
    priceIssues: {
      invalidFormat: number;
      zeroPrices: number;
      missing: number;
    };
  };
  
  recommendations: RecommendationItem[];
}

export interface RecommendationItem {
  priority: 'critical' | 'high' | 'medium' | 'low';
  category: 'attributes' | 'quality' | 'optimization';
  issue: string;
  affectedProducts: number;
  impact: string;
  action: string;
  estimatedRevenueLift?: string;
}

export interface ProductDistribution {
  byCategory: {
    name: string;
    count: number;
    percentage: number;
    avgPrice: number;
  }[];
  
  byBrand: {
    name: string;
    count: number;
    percentage: number;
  }[];
  
  byPriceRange: {
    range: string;
    count: number;
    percentage: number;
  }[];
  
  byAvailability: {
    'in stock': number;
    'out of stock': number;
    'preorder': number;
    'backorder': number;
    'unknown': number;
  };
}

export interface TitleAnalysis {
  averageLength: number;
  lengthDistribution: {
    range: string;
    count: number;
  }[];
  
  patterns: {
    withBrand: number;
    withColor: number;
    withSize: number;
    withPrice: number;
  };
  
  suggestions: string[];
}

export type FeedFormat = 'xml' | 'csv' | 'tsv' | 'json' | 'unknown';
export type InputType = 'file' | 'url';
