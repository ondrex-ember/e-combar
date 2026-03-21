// ============================================
// FEED ANALYZER - Health analysis & recommendations
// ============================================

import {
  ProductFeedItem,
  FeedHealthReport,
  RecommendationItem,
  ProductDistribution,
  TitleAnalysis
} from './feedTypes';

export class FeedAnalyzer {
  /**
   * Analyze feed health
   */
  analyze(products: ProductFeedItem[]): FeedHealthReport {
    const missingAttributes = this.analyzeMissingAttributes(products);
    const qualityIssues = this.analyzeQualityIssues(products);
    const recommendations = this.generateRecommendations(products, missingAttributes, qualityIssues);
    
    // Calculate overall score (0-100)
    const overallScore = this.calculateOverallScore(missingAttributes, qualityIssues, products.length);
    
    return {
      overview: {
        totalProducts: products.length,
        validProducts: products.filter(p => this.isValidProduct(p)).length,
        invalidProducts: products.filter(p => !this.isValidProduct(p)).length,
        overallScore,
        lastAnalyzed: new Date(),
      },
      missingAttributes,
      qualityIssues,
      recommendations,
    };
  }

  /**
   * Check if product has minimum required attributes
   */
  private isValidProduct(product: ProductFeedItem): boolean {
    return !!(
      product.id &&
      product.title &&
      product.link &&
      product.image_link &&
      product.price &&
      product.availability
    );
  }

  /**
   * Analyze missing attributes
   */
  private analyzeMissingAttributes(products: ProductFeedItem[]) {
    let missingGTIN = 0;
    let missingBrand = 0;
    let missingMPN = 0;
    let missingImages = 0;
    let missingIdentifiers = 0;
    let missingDescriptions = 0;
    let missingCategories = 0;
    let missingColors = 0;
    let missingSizes = 0;

    products.forEach(p => {
      if (!p.gtin) missingGTIN++;
      if (!p.brand) missingBrand++;
      if (!p.mpn) missingMPN++;
      if (!p.image_link) missingImages++;
      if (!p.gtin && !p.mpn && !p.brand) missingIdentifiers++;
      if (!p.description || p.description.length < 10) missingDescriptions++;
      if (!p.product_type && !p.google_product_category) missingCategories++;
      if (!p.color) missingColors++;
      if (!p.size) missingSizes++;
    });

    return {
      critical: {
        missingGTIN,
        missingBrand,
        missingMPN,
        missingImages,
        missingIdentifiers,
      },
      recommended: {
        missingDescriptions,
        missingCategories,
        missingColors,
        missingSizes,
      },
    };
  }

  /**
   * Analyze quality issues
   */
  private analyzeQualityIssues(products: ProductFeedItem[]) {
    let titleTooShort = 0;
    let titleTooLong = 0;
    let titleMissingBrand = 0;
    let descTooShort = 0;
    let descMissing = 0;
    let imageMissing = 0;
    let imagePotentiallyBroken = 0;
    let priceInvalid = 0;
    let priceZero = 0;
    let priceMissing = 0;

    products.forEach(p => {
      // Title issues
      if (p.title.length < 30) titleTooShort++;
      if (p.title.length > 150) titleTooLong++;
      if (p.brand && !p.title.toLowerCase().includes(p.brand.toLowerCase())) {
        titleMissingBrand++;
      }

      // Description issues
      if (!p.description) {
        descMissing++;
      } else if (p.description.length < 200) {
        descTooShort++;
      }

      // Image issues
      if (!p.image_link) {
        imageMissing++;
      } else if (!this.isValidImageURL(p.image_link)) {
        imagePotentiallyBroken++;
      }

      // Price issues
      if (!p.price) {
        priceMissing++;
      } else if (!this.isValidPrice(p.price)) {
        priceInvalid++;
      } else if (this.extractNumericPrice(p.price) === 0) {
        priceZero++;
      }
    });

    return {
      titleIssues: {
        tooShort: titleTooShort,
        tooLong: titleTooLong,
        missingBrand: titleMissingBrand,
      },
      descriptionIssues: {
        tooShort: descTooShort,
        missing: descMissing,
      },
      imageIssues: {
        missing: imageMissing,
        potentiallyBroken: imagePotentiallyBroken,
      },
      priceIssues: {
        invalidFormat: priceInvalid,
        zeroPrices: priceZero,
        missing: priceMissing,
      },
    };
  }

  /**
   * Validate image URL
   */
  private isValidImageURL(url: string): boolean {
    if (!url) return false;
    const lower = url.toLowerCase();
    return (
      (lower.startsWith('http://') || lower.startsWith('https://')) &&
      (lower.includes('.jpg') || lower.includes('.jpeg') || lower.includes('.png') || lower.includes('.webp') || lower.includes('.gif'))
    );
  }

  /**
   * Validate price format
   */
  private isValidPrice(price: string): boolean {
    if (!price) return false;
    // Should contain number and currency
    const hasNumber = /\d/.test(price);
    const hasCurrency = /CZK|EUR|USD|GBP|PLN|Kč|€|\$|£|zł/i.test(price);
    return hasNumber && hasCurrency;
  }

  /**
   * Extract numeric value from price string
   */
  private extractNumericPrice(price: string): number {
    const match = price.match(/[\d.,]+/);
    if (!match) return 0;
    const numStr = match[0].replace(/,/g, '.');
    return parseFloat(numStr) || 0;
  }

  /**
   * Generate recommendations
   */
  private generateRecommendations(
    products: ProductFeedItem[],
    missingAttrs: FeedHealthReport['missingAttributes'],
    qualityIssues: FeedHealthReport['qualityIssues']
  ): RecommendationItem[] {
    const recs: RecommendationItem[] = [];

    // Critical: Missing identifiers
    if (missingAttrs.critical.missingIdentifiers > 0) {
      recs.push({
        priority: 'critical',
        category: 'attributes',
        issue: 'Products missing all identifiers (GTIN, MPN, Brand)',
        affectedProducts: missingAttrs.critical.missingIdentifiers,
        impact: 'Products may be disapproved by GMC',
        action: `Add at least one identifier to ${missingAttrs.critical.missingIdentifiers} products`,
        estimatedRevenueLift: 'Critical for approval',
      });
    }

    // High: Missing GTIN
    if (missingAttrs.critical.missingGTIN > products.length * 0.3) {
      recs.push({
        priority: 'high',
        category: 'attributes',
        issue: 'High percentage of products missing GTIN',
        affectedProducts: missingAttrs.critical.missingGTIN,
        impact: 'Lower ranking in Shopping results',
        action: `Add GTIN to ${missingAttrs.critical.missingGTIN} products`,
        estimatedRevenueLift: '+15-25% impressions',
      });
    }

    // High: Missing images
    if (qualityIssues.imageIssues.missing > 0) {
      recs.push({
        priority: 'high',
        category: 'quality',
        issue: 'Products without images',
        affectedProducts: qualityIssues.imageIssues.missing,
        impact: 'Products cannot be displayed',
        action: `Add images to ${qualityIssues.imageIssues.missing} products`,
        estimatedRevenueLift: 'Required for display',
      });
    }

    // Medium: Short titles
    if (qualityIssues.titleIssues.tooShort > products.length * 0.2) {
      recs.push({
        priority: 'medium',
        category: 'optimization',
        issue: 'Titles too short (<30 chars)',
        affectedProducts: qualityIssues.titleIssues.tooShort,
        impact: 'Lower CTR and relevance',
        action: `Expand ${qualityIssues.titleIssues.tooShort} titles with brand, color, size`,
        estimatedRevenueLift: '+10-20% CTR',
      });
    }

    // Medium: Missing descriptions
    if (qualityIssues.descriptionIssues.missing > 0) {
      recs.push({
        priority: 'medium',
        category: 'quality',
        issue: 'Products without descriptions',
        affectedProducts: qualityIssues.descriptionIssues.missing,
        impact: 'Lower quality score',
        action: `Add descriptions to ${qualityIssues.descriptionIssues.missing} products`,
        estimatedRevenueLift: '+5-10% quality score',
      });
    }

    // Low: Missing colors (for apparel)
    if (missingAttrs.recommended.missingColors > products.length * 0.5) {
      recs.push({
        priority: 'low',
        category: 'optimization',
        issue: 'Many products missing color attribute',
        affectedProducts: missingAttrs.recommended.missingColors,
        impact: 'Less specific targeting',
        action: `Add color to ${missingAttrs.recommended.missingColors} products`,
        estimatedRevenueLift: '+5% specificity',
      });
    }

    // Sort by priority
    const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    recs.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

    return recs;
  }

  /**
   * Calculate overall health score (0-100)
   */
  private calculateOverallScore(
    missingAttrs: FeedHealthReport['missingAttributes'],
    qualityIssues: FeedHealthReport['qualityIssues'],
    totalProducts: number
  ): number {
    let score = 100;

    // Deduct for missing critical attributes
    const criticalMissingPct = (
      missingAttrs.critical.missingGTIN +
      missingAttrs.critical.missingBrand +
      missingAttrs.critical.missingImages
    ) / (totalProducts * 3);
    score -= criticalMissingPct * 40; // Up to -40 points

    // Deduct for quality issues
    const qualityIssuePct = (
      qualityIssues.titleIssues.tooShort +
      qualityIssues.titleIssues.tooLong +
      qualityIssues.descriptionIssues.missing
    ) / (totalProducts * 3);
    score -= qualityIssuePct * 30; // Up to -30 points

    // Deduct for price issues
    const priceIssuePct = (
      qualityIssues.priceIssues.missing +
      qualityIssues.priceIssues.invalidFormat
    ) / (totalProducts * 2);
    score -= priceIssuePct * 20; // Up to -20 points

    // Deduct for missing identifiers (critical)
    if (missingAttrs.critical.missingIdentifiers > 0) {
      const identifierPct = missingAttrs.critical.missingIdentifiers / totalProducts;
      score -= identifierPct * 10;
    }

    return Math.max(0, Math.round(score));
  }

  /**
   * Analyze product distribution
   */
  analyzeDistribution(products: ProductFeedItem[]): ProductDistribution {
    // By category
    const categoryMap = new Map<string, { count: number; totalPrice: number }>();
    products.forEach(p => {
      const cat = p.product_type || p.google_product_category || 'Uncategorized';
      const existing = categoryMap.get(cat) || { count: 0, totalPrice: 0 };
      const price = this.extractNumericPrice(p.price || '0');
      categoryMap.set(cat, {
        count: existing.count + 1,
        totalPrice: existing.totalPrice + price,
      });
    });

    const byCategory = Array.from(categoryMap.entries())
      .map(([name, data]) => ({
        name,
        count: data.count,
        percentage: (data.count / products.length) * 100,
        avgPrice: data.totalPrice / data.count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // By brand
    const brandMap = new Map<string, number>();
    products.forEach(p => {
      const brand = p.brand || 'No Brand';
      brandMap.set(brand, (brandMap.get(brand) || 0) + 1);
    });

    const byBrand = Array.from(brandMap.entries())
      .map(([name, count]) => ({
        name,
        count,
        percentage: (count / products.length) * 100,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // By price range
    const priceRanges = [
      { range: '0-500', min: 0, max: 500 },
      { range: '500-1000', min: 500, max: 1000 },
      { range: '1000-2000', min: 1000, max: 2000 },
      { range: '2000-5000', min: 2000, max: 5000 },
      { range: '5000+', min: 5000, max: Infinity },
    ];

    const byPriceRange = priceRanges.map(({ range, min, max }) => {
      const count = products.filter(p => {
        const price = this.extractNumericPrice(p.price || '0');
        return price >= min && price < max;
      }).length;
      return {
        range,
        count,
        percentage: (count / products.length) * 100,
      };
    });

    // By availability
    const byAvailability = {
      'in stock': products.filter(p => p.availability === 'in stock').length,
      'out of stock': products.filter(p => p.availability === 'out of stock').length,
      'preorder': products.filter(p => p.availability === 'preorder').length,
      'backorder': products.filter(p => p.availability === 'backorder').length,
      'unknown': products.filter(p => !p.availability).length,
    };

    return {
      byCategory,
      byBrand,
      byPriceRange,
      byAvailability,
    };
  }

  /**
   * Analyze title optimization
   */
analyzeTitles(products: ProductFeedItem[]): TitleAnalysis {
    // Filtrujeme jen reálné titulky, aby nám nuly nekazily průměr!
    const validLengths = products
      .map(p => p.title?.trim().length || 0)
      .filter(len => len > 0);
      
    const averageLength = validLengths.length > 0 
      ? validLengths.reduce((a, b) => a + b, 0) / validLengths.length 
      : 0;

    const lengthRanges = [
      { range: 'Chybí (0)', min: 0, max: 1 }, // Nová kategorie pro chybějící
      { range: '1-30 (Krátké)', min: 1, max: 30 },
      { range: '30-50', min: 30, max: 50 },
      { range: '50-70', min: 50, max: 70 },
      { range: '70-100', min: 70, max: 100 },
      { range: '100-150', min: 100, max: 150 },
      { range: '150+', min: 150, max: Infinity },
    ];

    const lengthDistribution = lengthRanges.map(({ range, min, max }) => ({
      range,
      count: products.filter(p => {
        const len = p.title?.trim().length || 0;
        return len >= min && len < max;
      }).length,
    }));

    const patterns = {
      withBrand: products.filter(p => p.brand && p.title.toLowerCase().includes(p.brand.toLowerCase())).length,
      withColor: products.filter(p => p.color && p.title.toLowerCase().includes(p.color.toLowerCase())).length,
      withSize: products.filter(p => p.size && p.title.toLowerCase().includes(p.size.toLowerCase())).length,
      withPrice: products.filter(p => /\d+\s*(kč|czk|eur|€)/i.test(p.title)).length,
    };

    const suggestions: string[] = [];
    if (patterns.withBrand < products.length * 0.7) {
      suggestions.push(`Přidejte značku (Brand) do ${products.length - patterns.withBrand} titulků.`);
    }
    if (averageLength > 0 && averageLength < 40) {
      suggestions.push('Průměrná délka titulku je velmi nízká. Rozšiřte je o barvu, velikost nebo materiál.');
    }

    return {
      averageLength,
      lengthDistribution,
      patterns,
      suggestions,
    };
  }
