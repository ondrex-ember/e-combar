// ============================================
// FEED PARSER - Core parsing logic
// ============================================

import { ProductFeedItem, FeedFormat } from './feedTypes';

export class FeedParser {
  /**
   * Main parsing entry point
   */
  async parse(input: File | string): Promise<ProductFeedItem[]> {
    const format = await this.detectFormat(input);
    console.log('Detected format:', format);
    
    switch (format) {
      case 'xml':
        return this.parseXML(input);
      case 'csv':
        return this.parseCSV(input, ',');
      case 'tsv':
        return this.parseCSV(input, '\t');
      case 'json':
        return this.parseJSON(input);
      default:
        throw new Error(`Unsupported format: ${format}`);
    }
  }

  /**
   * Detect feed format from file or URL
   */
  private async detectFormat(input: File | string): Promise<FeedFormat> {
    // URL input
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        // Fetch and detect from content
        const response = await fetch(input);
        const text = await response.text();
        return this.detectFormatFromContent(text, input);
      }
      return this.detectFormatFromContent(input, '');
    }
    
    // File input
    const filename = input.name.toLowerCase();
    if (filename.endsWith('.xml')) return 'xml';
    if (filename.endsWith('.csv')) return 'csv';
    if (filename.endsWith('.tsv') || filename.endsWith('.txt')) return 'tsv';
    if (filename.endsWith('.json')) return 'json';
    
    // Fallback: read content
    const text = await input.text();
    return this.detectFormatFromContent(text, filename);
  }

  /**
   * Detect format from content
   */
  private detectFormatFromContent(content: string, filename: string): FeedFormat {
    const trimmed = content.trim();
    
    if (trimmed.startsWith('<?xml') || trimmed.startsWith('<rss') || trimmed.startsWith('<feed')) {
      return 'xml';
    }
    
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return 'json';
    }
    
    // CSV vs TSV detection
    const firstLine = trimmed.split('\n')[0];
    const commaCount = (firstLine.match(/,/g) || []).length;
    const tabCount = (firstLine.match(/\t/g) || []).length;
    
    if (tabCount > commaCount) return 'tsv';
    if (commaCount > 0) return 'csv';
    
    return 'unknown';
  }

  /**
   * Parse XML feed (Google Shopping RSS format)
   */
  private async parseXML(input: File | string): Promise<ProductFeedItem[]> {
    let xmlText: string;
    
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        const response = await fetch(input);
        xmlText = await response.text();
      } else {
        xmlText = input;
      }
    } else {
      xmlText = await input.text();
    }
    
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    
    // Check for parsing errors
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      throw new Error('XML parsing error: ' + parserError.textContent);
    }
    
    // Support both <item> (RSS) and <entry> (Atom) formats
    const items = doc.querySelectorAll('item, entry');
    const products: ProductFeedItem[] = [];
    
    items.forEach((item) => {
      try {
        const product: ProductFeedItem = {
          id: this.getXMLValue(item, 'g:id') || this.getXMLValue(item, 'id') || '',
          title: this.getXMLValue(item, 'g:title') || this.getXMLValue(item, 'title') || '',
          description: this.getXMLValue(item, 'g:description') || this.getXMLValue(item, 'description') || this.getXMLValue(item, 'summary') || '',
          link: this.getXMLValue(item, 'g:link') || this.getXMLValue(item, 'link') || '',
          image_link: this.getXMLValue(item, 'g:image_link') || this.getXMLValue(item, 'image_link') || '',
          price: this.getXMLValue(item, 'g:price') || this.getXMLValue(item, 'price') || '',
          availability: this.normalizeAvailability(this.getXMLValue(item, 'g:availability') || this.getXMLValue(item, 'availability') || ''),
          brand: this.getXMLValue(item, 'g:brand'),
          gtin: this.getXMLValue(item, 'g:gtin') || this.getXMLValue(item, 'gtin'),
          mpn: this.getXMLValue(item, 'g:mpn') || this.getXMLValue(item, 'mpn'),
          product_type: this.getXMLValue(item, 'g:product_type'),
          google_product_category: this.getXMLValue(item, 'g:google_product_category'),
          condition: this.getXMLValue(item, 'g:condition') as any,
          color: this.getXMLValue(item, 'g:color'),
          gender: this.getXMLValue(item, 'g:gender') as any,
          material: this.getXMLValue(item, 'g:material'),
          size: this.getXMLValue(item, 'g:size'),
          item_group_id: this.getXMLValue(item, 'g:item_group_id'),
          additional_image_link: this.getXMLValue(item, 'g:additional_image_link'),
          sale_price: this.getXMLValue(item, 'g:sale_price'),
          sale_price_effective_date: this.getXMLValue(item, 'g:sale_price_effective_date'),
          custom_label_0: this.getXMLValue(item, 'g:custom_label_0'),
          custom_label_1: this.getXMLValue(item, 'g:custom_label_1'),
          custom_label_2: this.getXMLValue(item, 'g:custom_label_2'),
          custom_label_3: this.getXMLValue(item, 'g:custom_label_3'),
          custom_label_4: this.getXMLValue(item, 'g:custom_label_4'),
        };
        
        products.push(product);
      } catch (error) {
        console.error('Error parsing XML item:', error);
      }
    });
    
    console.log(`Parsed ${products.length} products from XML`);
    return products;
  }

  /**
   * Get value from XML element (supports namespaces)
   */
  private getXMLValue(item: Element, tagName: string): string {
    // Try with namespace prefix (g:)
    let element = item.querySelector(tagName);
    
    // Try without namespace
    if (!element) {
      const plainTag = tagName.replace('g:', '');
      element = item.querySelector(plainTag);
    }
    
    // Try with different namespace prefixes
    if (!element) {
      const baseTag = tagName.split(':')[1] || tagName;
      element = item.querySelector(`[*|${baseTag}]`);
    }
    
    if (!element) return '';
    
    // Get href for <link> elements
    if (tagName.includes('link')) {
      const href = element.getAttribute('href');
      if (href) return href;
    }
    
    return element.textContent?.trim() || '';
  }

  /**
   * Parse CSV/TSV feed
   */
  private async parseCSV(input: File | string, delimiter: string): Promise<ProductFeedItem[]> {
    let csvText: string;
    
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        const response = await fetch(input);
        csvText = await response.text();
      } else {
        csvText = input;
      }
    } else {
      csvText = await input.text();
    }
    
    // Simple CSV parser (basic implementation)
    const lines = csvText.split('\n').filter(line => line.trim());
    if (lines.length === 0) {
      throw new Error('Empty CSV file');
    }
    
    // Parse header
    const headers = this.parseCSVLine(lines[0], delimiter);
    const products: ProductFeedItem[] = [];
    
    // Parse rows
    for (let i = 1; i < lines.length; i++) {
      try {
        const values = this.parseCSVLine(lines[i], delimiter);
        const row: Record<string, string> = {};
        
        headers.forEach((header, idx) => {
          row[header.toLowerCase().trim()] = values[idx] || '';
        });
        
        const product: ProductFeedItem = {
          id: row.id || row.ID || '',
          title: row.title || row.Title || '',
          description: row.description || row.Description || '',
          link: row.link || row.Link || row.product_url || '',
          image_link: row.image_link || row['image link'] || row.image_url || row.ImageLink || '',
          price: row.price || row.Price || '',
          availability: this.normalizeAvailability(row.availability || row.Availability || row.stock_status || ''),
          brand: row.brand || row.Brand,
          gtin: row.gtin || row.GTIN || row.ean || row.EAN || row.upc || row.UPC,
          mpn: row.mpn || row.MPN,
          product_type: row.product_type || row['product type'] || row.category,
          google_product_category: row.google_product_category || row['google product category'],
          condition: row.condition as any,
          color: row.color || row.Color || row.colour,
          gender: row.gender as any,
          material: row.material,
          size: row.size || row.Size,
          item_group_id: row.item_group_id || row['item group id'],
          additional_image_link: row.additional_image_link || row['additional image link'],
          sale_price: row.sale_price || row['sale price'],
          custom_label_0: row.custom_label_0 || row['custom label 0'],
          custom_label_1: row.custom_label_1 || row['custom label 1'],
          custom_label_2: row.custom_label_2 || row['custom label 2'],
          custom_label_3: row.custom_label_3 || row['custom label 3'],
          custom_label_4: row.custom_label_4 || row['custom label 4'],
        };
        
        products.push(product);
      } catch (error) {
        console.error(`Error parsing CSV row ${i}:`, error);
      }
    }
    
    console.log(`Parsed ${products.length} products from CSV/TSV`);
    return products;
  }

  /**
   * Parse single CSV line (handles quoted values)
   */
  private parseCSVLine(line: string, delimiter: string): string[] {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        values.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    
    values.push(current);
    return values.map(v => v.trim().replace(/^"|"$/g, ''));
  }

  /**
   * Parse JSON feed
   */
  private async parseJSON(input: File | string): Promise<ProductFeedItem[]> {
    let jsonText: string;
    
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        const response = await fetch(input);
        jsonText = await response.text();
      } else {
        jsonText = input;
      }
    } else {
      jsonText = await input.text();
    }
    
    const data = JSON.parse(jsonText);
    
    // Support different JSON structures
    let items: any[];
    if (Array.isArray(data)) {
      items = data;
    } else if (data.products && Array.isArray(data.products)) {
      items = data.products;
    } else if (data.items && Array.isArray(data.items)) {
      items = data.items;
    } else {
      throw new Error('Unsupported JSON structure');
    }
    
    const products: ProductFeedItem[] = items.map((item: any) => ({
      id: item.id || item.ID || '',
      title: item.title || item.name || '',
      description: item.description || item.desc || '',
      link: item.link || item.url || item.product_url || '',
      image_link: item.image_link || item.image || item.image_url || '',
      price: item.price || '',
      availability: this.normalizeAvailability(item.availability || item.stock_status || ''),
      brand: item.brand,
      gtin: item.gtin || item.ean || item.upc,
      mpn: item.mpn,
      product_type: item.product_type || item.category,
      google_product_category: item.google_product_category,
      condition: item.condition,
      color: item.color || item.colour,
      gender: item.gender,
      material: item.material,
      size: item.size,
      item_group_id: item.item_group_id,
      additional_image_link: item.additional_image_link,
      sale_price: item.sale_price,
      custom_label_0: item.custom_label_0,
      custom_label_1: item.custom_label_1,
      custom_label_2: item.custom_label_2,
      custom_label_3: item.custom_label_3,
      custom_label_4: item.custom_label_4,
    }));
    
    console.log(`Parsed ${products.length} products from JSON`);
    return products;
  }

  /**
   * Normalize availability values
   */
  private normalizeAvailability(value: string): ProductFeedItem['availability'] {
    const normalized = value.toLowerCase().trim();
    
    if (normalized.includes('in stock') || normalized === 'in_stock' || normalized === 'instock') {
      return 'in stock';
    }
    if (normalized.includes('out of stock') || normalized === 'out_of_stock' || normalized === 'outofstock') {
      return 'out of stock';
    }
    if (normalized.includes('preorder') || normalized === 'pre-order' || normalized === 'pre_order') {
      return 'preorder';
    }
    if (normalized.includes('backorder') || normalized === 'back-order' || normalized === 'back_order') {
      return 'backorder';
    }
    
    return '';
  }
}
