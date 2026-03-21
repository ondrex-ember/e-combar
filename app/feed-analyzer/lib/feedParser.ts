// ============================================
// FEED PARSER - Enhanced version with debugging
// ============================================

import { ProductFeedItem, FeedFormat } from './feedTypes';

export class FeedParser {
  /**
   * Main parsing entry point
   */
async parse(input: File | string): Promise<ProductFeedItem[]> {
  const xmlText = typeof input === 'string' ? await this.fetchFeed(input) : await input.text();
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

  // Hledáme všechny možné kontejnery produktů napříč trhy
  // SHOPITEM (CZ/SK), offer (PL/Ceneo), item (Google/DE/FB), entry (Atom)
  const items = Array.from(xmlDoc.querySelectorAll('item, entry, product, SHOPITEM, offer'));

  return items.map(item => {
    return {
      // ID: Hledáme ITEM_ID (CZ), id (Global), id (PL)
      id: this.getMultiValue(item, ['ITEM_ID', 'g:id', 'id', 'id_product']),

      // NÁZEV: PRODUCTNAME (CZ), title (Google), name (PL/Ceneo), productname (DE)
      title: this.getMultiValue(item, ['PRODUCTNAME', 'PRODUCT', 'g:title', 'title', 'name', 'productname']),

      // POPIS: DESCRIPTION (CZ), g:description (Google), desc (PL), description
      description: this.getMultiValue(item, ['DESCRIPTION', 'g:description', 'description', 'desc', 'summary']),

      // LINK: URL (CZ), g:link (Google), url (PL), link (DE)
      link: this.getMultiValue(item, ['URL', 'g:link', 'link', 'url']),

      // OBRÁZEK: IMGURL (CZ), g:image_link (Google), image (PL), image_link, imageurl
      image_link: this.getMultiValue(item, ['IMGURL', 'g:image_link', 'image_link', 'image', 'imageurl', 'img_url']),

      // CENA: PRICE_VAT (CZ), g:price (Google), price (PL/DE)
      price: this.getMultiValue(item, ['PRICE_VAT', 'PRICE', 'g:price', 'price', 'brutto_price']),

      // ZNAČKA: MANUFACTURER (CZ), g:brand (Google), producer (PL), brand
      brand: this.getMultiValue(item, ['MANUFACTURER', 'g:brand', 'brand', 'producer', 'manufacturer']),

      // KATEGORIE: CATEGORYTEXT (CZ), g:google_product_category, category, cat
      category: this.getMultiValue(item, ['CATEGORYTEXT', 'g:google_product_category', 'category', 'cat', 'type']),

      // EAN: Speciálně pro evropské trhy (EAN, g:gtin)
      ean: this.getMultiValue(item, ['EAN', 'g:gtin', 'gtin', 'ean_code'])
    };
  });
}

// Pomocná metoda pro prohledání více možných tagů
private getMultiValue(parent: Element, selectors: string[]): string {
  for (const selector of selectors) {
    // Zkusíme najít tag (podporuje i namespace jako g:title)
    const element = parent.getElementsByTagName(selector)[0] || parent.querySelector(selector);
    if (element && element.textContent) {
      return element.textContent.trim();
    }
  }
  return '';
}

  /**
   * Detect feed format from file or URL
   */
  private async detectFormat(input: File | string): Promise<FeedFormat> {
    // URL input
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        try {
          // Use API proxy to avoid CORS issues
          const proxyUrl = `/api/feed-proxy?url=${encodeURIComponent(input)}`;
          console.log('🌐 Fetching via proxy:', proxyUrl);
          
          const response = await fetch(proxyUrl);
          
          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}`);
          }
          
          const text = await response.text();
          return this.detectFormatFromContent(text, input);
        } catch (error: any) {
          console.error('❌ Proxy fetch failed:', error);
          throw new Error('Failed to fetch URL: ' + error.message);
        }
      }
      return this.detectFormatFromContent(input, '');
    }
    
    // File input
    const filename = input.name.toLowerCase();
    console.log('📁 Filename:', filename);
    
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
        console.log('🌐 Fetching XML via proxy...');
        const proxyUrl = `/api/feed-proxy?url=${encodeURIComponent(input)}`;
        const response = await fetch(proxyUrl);
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        xmlText = await response.text();
      } else {
        xmlText = input;
      }
    } else {
      console.log('📄 Reading file...');
      xmlText = await input.text();
    }
    
    console.log('📊 XML Text length:', xmlText.length, 'characters');
    console.log('🔍 XML Preview (first 300 chars):', xmlText.substring(0, 300));
    
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    
    // Check for parsing errors
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      console.error('❌ XML Parser Error:', parserError.textContent);
      throw new Error('XML parsing error: ' + parserError.textContent);
    }
    
    // Try multiple selectors for items
    let items = doc.querySelectorAll('item');
    console.log('🔍 Found <item> elements:', items.length);
    
    if (items.length === 0) {
      items = doc.querySelectorAll('entry');
      console.log('🔍 Found <entry> elements:', items.length);
    }
    
    if (items.length === 0) {
      items = doc.querySelectorAll('product');
      console.log('🔍 Found <product> elements:', items.length);
    }
    
    if (items.length === 0) {
      console.error('❌ No items found! XML structure:', doc.documentElement?.outerHTML?.substring(0, 500));
      
      // Try to find ANY elements with common product attributes
      const possibleItems = doc.querySelectorAll('[id], [title], [name]');
      console.log('🔍 Found elements with id/title/name:', possibleItems.length);
      
      if (possibleItems.length === 0) {
        throw new Error('No product items found in XML. Expected <item>, <entry>, or <product> elements.');
      }
    }
    
    const products: ProductFeedItem[] = [];
    console.log('🔄 Processing', items.length, 'items...');
    
    items.forEach((item, index) => {
      try {
        // Debug first item
        if (index === 0) {
          console.log('🔍 First item structure:', item.outerHTML?.substring(0, 500));
        }
        
        const product: ProductFeedItem = {
          // Try multiple ways to get ID
          id: this.getXMLValue(item, 'g:id') || 
              this.getXMLValue(item, 'id') || 
              this.getXMLAttribute(item, 'id') ||
              `product-${index}`,
              
          // Try multiple ways to get title
          title: this.getXMLValue(item, 'g:title') || 
                 this.getXMLValue(item, 'title') ||
                 this.getXMLValue(item, 'name') ||
                 '',
                 
          description: this.getXMLValue(item, 'g:description') || 
                      this.getXMLValue(item, 'description') || 
                      this.getXMLValue(item, 'summary') ||
                      this.getXMLValue(item, 'content') ||
                      '',
                      
          link: this.getXMLValue(item, 'g:link') || 
                this.getXMLValue(item, 'link') ||
                this.getXMLAttribute(item.querySelector('link'), 'href') ||
                '',
                
          image_link: this.getXMLValue(item, 'g:image_link') || 
                      this.getXMLValue(item, 'image_link') ||
                      this.getXMLValue(item, 'image') ||
                      this.getXMLValue(item, 'imageUrl') ||
                      '',
                      
          price: this.getXMLValue(item, 'g:price') || 
                 this.getXMLValue(item, 'price') ||
                 '',
                 
          availability: this.normalizeAvailability(
            this.getXMLValue(item, 'g:availability') || 
            this.getXMLValue(item, 'availability') ||
            this.getXMLValue(item, 'stock_status') ||
            ''
          ),
          
          brand: this.getXMLValue(item, 'g:brand') || this.getXMLValue(item, 'brand'),
          gtin: this.getXMLValue(item, 'g:gtin') || this.getXMLValue(item, 'gtin') || this.getXMLValue(item, 'ean'),
          mpn: this.getXMLValue(item, 'g:mpn') || this.getXMLValue(item, 'mpn'),
          product_type: this.getXMLValue(item, 'g:product_type') || this.getXMLValue(item, 'product_type'),
          google_product_category: this.getXMLValue(item, 'g:google_product_category'),
          condition: this.getXMLValue(item, 'g:condition') as any,
          color: this.getXMLValue(item, 'g:color') || this.getXMLValue(item, 'color'),
          gender: this.getXMLValue(item, 'g:gender') as any,
          material: this.getXMLValue(item, 'g:material'),
          size: this.getXMLValue(item, 'g:size') || this.getXMLValue(item, 'size'),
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
        
        // Debug first product
        if (index === 0) {
          console.log('✅ First product parsed:', {
            id: product.id,
            title: product.title?.substring(0, 50),
            price: product.price,
            hasImage: !!product.image_link
          });
        }
        
        products.push(product);
      } catch (error) {
        console.error(`❌ Error parsing XML item ${index}:`, error);
      }
    });
    
    console.log('✅ Successfully parsed', products.length, 'products from XML');
    
    if (products.length === 0) {
      throw new Error('Parsing completed but no valid products found. Check console for details.');
    }
    
    return products;
  }

  /**
   * Get value from XML element (supports namespaces)
   */
  private getXMLValue(item: Element, tagName: string): string {
    let element: Element | null = null;
    
    // Remove g: prefix for searching
    const plainTag = tagName.replace('g:', '');
    
    // Method 1: Try getElementsByTagName (works with namespaces)
    const elements = item.getElementsByTagName(plainTag);
    if (elements.length > 0) {
      element = elements[0];
    }
    
    // Method 2: Try with namespace URI
    if (!element) {
      const nsElements = item.getElementsByTagNameNS('http://base.google.com/ns/1.0', plainTag);
      if (nsElements.length > 0) {
        element = nsElements[0];
      }
    }
    
    // Method 3: Case-insensitive search through all elements
    if (!element) {
      const allElements = item.getElementsByTagName('*');
      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i];
        if (el.localName?.toLowerCase() === plainTag.toLowerCase()) {
          element = el;
          break;
        }
      }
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
   * Get attribute from element
   */
  private getXMLAttribute(element: Element | null, attrName: string): string {
    if (!element) return '';
    return element.getAttribute(attrName) || '';
  }

  /**
   * Parse CSV/TSV feed
   */
  private async parseCSV(input: File | string, delimiter: string): Promise<ProductFeedItem[]> {
    let csvText: string;
    
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        console.log('🌐 Fetching CSV via proxy...');
        const proxyUrl = `/api/feed-proxy?url=${encodeURIComponent(input)}`;
        const response = await fetch(proxyUrl);
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        csvText = await response.text();
      } else {
        csvText = input;
      }
    } else {
      console.log('📄 Reading CSV file...');
      csvText = await input.text();
    }
    
    console.log('📊 CSV Text length:', csvText.length, 'characters');
    
    // Simple CSV parser (basic implementation)
    const lines = csvText.split('\n').filter(line => line.trim());
    if (lines.length === 0) {
      throw new Error('Empty CSV file');
    }
    
    console.log('📋 Total lines:', lines.length);
    
    // Parse header
    const headers = this.parseCSVLine(lines[0], delimiter);
    console.log('📊 Headers found:', headers.length, '→', headers.slice(0, 10).join(', '));
    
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
          id: row.id || row.ID || row['product id'] || `product-${i}`,
          title: row.title || row.Title || row.name || '',
          description: row.description || row.Description || '',
          link: row.link || row.Link || row.product_url || row.url || '',
          image_link: row.image_link || row['image link'] || row.image_url || row.ImageLink || row.image || '',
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
        
        if (i === 1) {
          console.log('✅ First CSV product:', {
            id: product.id,
            title: product.title?.substring(0, 50),
            price: product.price
          });
        }
        
        products.push(product);
      } catch (error) {
        console.error(`❌ Error parsing CSV row ${i}:`, error);
      }
    }
    
    console.log('✅ Successfully parsed', products.length, 'products from CSV/TSV');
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
        console.log('🌐 Fetching JSON via proxy...');
        const proxyUrl = `/api/feed-proxy?url=${encodeURIComponent(input)}`;
        const response = await fetch(proxyUrl);
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `HTTP ${response.status}`);
        }
        
        jsonText = await response.text();
      } else {
        jsonText = input;
      }
    } else {
      console.log('📄 Reading JSON file...');
      jsonText = await input.text();
    }
    
    console.log('📊 JSON Text length:', jsonText.length, 'characters');
    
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
      throw new Error('Unsupported JSON structure. Expected array or {products: [...]} or {items: [...]}');
    }
    
    console.log('✅ Found', items.length, 'items in JSON');
    
    const products: ProductFeedItem[] = items.map((item: any, index: number) => ({
      id: item.id || item.ID || item.product_id || `product-${index}`,
      title: item.title || item.name || item.product_name || '',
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
    
    console.log('✅ Successfully parsed', products.length, 'products from JSON');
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
