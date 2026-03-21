// ============================================
// FEED PARSER - Enhanced Universal Version (CZ/SK/PL/DE/GLOBAL)
// ============================================

import { ProductFeedItem, FeedFormat } from './feedTypes';

export class FeedParser {
  /**
   * Main parsing entry point
   */
  async parse(input: File | string): Promise<ProductFeedItem[]> {
    const format = await this.detectFormat(input);
    console.log('🔍 Detected format:', format);
    
    try {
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
    } catch (error: any) {
      console.error('❌ Parse error:', error);
      throw error;
    }
  }

  /**
   * Detect feed format from file or URL
   */
  private async detectFormat(input: File | string): Promise<FeedFormat> {
    if (typeof input === 'string') {
      if (input.startsWith('http')) {
        try {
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
    
    const filename = input.name.toLowerCase();
    console.log('📁 Filename:', filename);
    
    if (filename.endsWith('.xml')) return 'xml';
    if (filename.endsWith('.csv')) return 'csv';
    if (filename.endsWith('.tsv') || filename.endsWith('.txt')) return 'tsv';
    if (filename.endsWith('.json')) return 'json';
    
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
    
    const firstLine = trimmed.split('\n')[0];
    const commaCount = (firstLine.match(/,/g) || []).length;
    const tabCount = (firstLine.match(/\t/g) || []).length;
    
    if (tabCount > commaCount) return 'tsv';
    if (commaCount > 0) return 'csv';
    
    return 'unknown';
  }

  /**
   * Pomocná funkce pro Universal Parser (Hledá přes pole možných aliasů tagů)
   */
  private getMultiXMLValue(item: Element, tagNames: string[]): string {
    for (const tag of tagNames) {
      const val = this.getXMLValue(item, tag);
      if (val) return val;
    }
    return '';
  }

  /**
   * Parse XML feed (Universal: Heureka, Zbozi, Google, Ceneo, Idealo...)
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
    
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      console.error('❌ XML Parser Error:', parserError.textContent);
      throw new Error('XML parsing error: ' + parserError.textContent);
    }
    
    // Univerzální detekce kontejneru produktu
    const items = doc.querySelectorAll('SHOPITEM, item, offer, entry, product');
    console.log('🔍 Found product containers:', items.length);
    
    if (items.length === 0) {
      console.error('❌ No items found! XML structure:', doc.documentElement?.outerHTML?.substring(0, 500));
      throw new Error('Nenalezeny žádné produkty. Očekáváno: <SHOPITEM>, <item>, <offer>, <entry> nebo <product>.');
    }
    
    const products: ProductFeedItem[] = [];
    console.log('🔄 Processing', items.length, 'items...');
    
    items.forEach((item, index) => {
      try {
        const product: ProductFeedItem = {
          // ID
          id: this.getMultiXMLValue(item, ['g:id', 'ITEM_ID', 'id', 'offerId']) || 
              this.getXMLAttribute(item, 'id') ||
              `product-${index}`,
              
          // Názvy a texty (Heureka, Ceneo, Google)
           title: this.getMultiXMLValue(item, ['g:title', 'PRODUCTNAME', 'PRODUCT_NAME', 'NAME', 'TITLE', 'name', 'title', 'productname', 'Nazev']),
           description: this.getMultiXMLValue(item, ['g:description', 'DESCRIPTION', 'POPIS', 'desc', 'description', 'summary', 'content']),
                      
          // Odkazy
          link: this.getMultiXMLValue(item, ['g:link', 'URL', 'LINK', 'link']) || 
          this.getXMLAttribute(item.querySelector('link'), 'href'),
                
          image_link: this.getMultiXMLValue(item, ['g:image_link', 'IMGURL', 'IMAGE', 'image', 'image_url', 'imageUrl']),                      
          
          // Ceny a dostupnost
          price: this.getMultiXMLValue(item, ['g:price', 'PRICE_VAT', 'PRICE', 'CENA', 'price']),
          availability: this.normalizeAvailability(
          this.getMultiXMLValue(item, ['g:availability', 'DELIVERY_DATE', 'AVAILABILITY', 'availability', 'avail', 'stock_status'])
          ),
          
          
          // Ostatní atributy
          brand: this.getMultiXMLValue(item, ['g:brand', 'MANUFACTURER', 'VÝROBCE', 'VYROBCE', 'BRAND', 'brand', 'producer']),
          gtin: this.getMultiXMLValue(item, ['g:gtin', 'EAN', 'GTIN', 'gtin', 'ean']),
          mpn: this.getMultiXMLValue(item, ['g:mpn', 'PRODUCTNO', 'mpn']),
          product_type: this.getMultiXMLValue(item, ['g:product_type', 'CATEGORYTEXT', 'category']),
          google_product_category: this.getXMLValue(item, 'g:google_product_category'),
          condition: this.getXMLValue(item, 'g:condition') as any,
          color: this.getMultiXMLValue(item, ['g:color', 'PARAM_COLOR', 'color', 'colour']),
          gender: this.getXMLValue(item, 'g:gender') as any,
          material: this.getXMLValue(item, 'g:material'),
          size: this.getMultiXMLValue(item, ['g:size', 'PARAM_SIZE', 'size']),
          item_group_id: this.getMultiXMLValue(item, ['g:item_group_id', 'ITEMGROUP_ID', 'groupId']),
          additional_image_link: this.getXMLValue(item, 'g:additional_image_link'),
          sale_price: this.getXMLValue(item, 'g:sale_price'),
          sale_price_effective_date: this.getXMLValue(item, 'g:sale_price_effective_date'),
          custom_label_0: this.getXMLValue(item, 'g:custom_label_0'),
          custom_label_1: this.getXMLValue(item, 'g:custom_label_1'),
          custom_label_2: this.getXMLValue(item, 'g:custom_label_2'),
          custom_label_3: this.getXMLValue(item, 'g:custom_label_3'),
          custom_label_4: this.getXMLValue(item, 'g:custom_label_4'),
        };
        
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
    return products;
  }

  /**
   * Get value from XML element (supports namespaces)
   */
  private getXMLValue(item: Element, tagName: string): string {
    let element: Element | null = null;
    const plainTag = tagName.replace('g:', '');
    
    const elements = item.getElementsByTagName(plainTag);
    if (elements.length > 0) {
      element = elements[0];
    }
    
    if (!element) {
      const nsElements = item.getElementsByTagNameNS('http://base.google.com/ns/1.0', plainTag);
      if (nsElements.length > 0) {
        element = nsElements[0];
      }
    }
    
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
    
    const lines = csvText.split('\n').filter(line => line.trim());
    if (lines.length === 0) throw new Error('Empty CSV file');
    
    const headers = this.parseCSVLine(lines[0], delimiter);
    const products: ProductFeedItem[] = [];
    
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
        
        products.push(product);
      } catch (error) {
        console.error(`❌ Error parsing CSV row ${i}:`, error);
      }
    }
    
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
      if (char === '"') inQuotes = !inQuotes;
      else if (char === delimiter && !inQuotes) {
        values.push(current);
        current = '';
      } else current += char;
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
        const proxyUrl = `/api/feed-proxy?url=${encodeURIComponent(input)}`;
        const response = await fetch(proxyUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        jsonText = await response.text();
      } else jsonText = input;
    } else jsonText = await input.text();
    
    const data = JSON.parse(jsonText);
    let items: any[];
    
    if (Array.isArray(data)) items = data;
    else if (data.products && Array.isArray(data.products)) items = data.products;
    else if (data.items && Array.isArray(data.items)) items = data.items;
    else throw new Error('Unsupported JSON structure. Expected array or {products: [...]} or {items: [...]}');
    
    return items.map((item: any, index: number) => ({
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
    }));
  }

  /**
   * Sjednocení různých formátů dostupnosti (včetně Heureka čísel a CZ/PL/DE jazyků)
   */
  private normalizeAvailability(value: string): ProductFeedItem['availability'] {
    const clean = value.toLowerCase().trim();
    if (!clean) return '';

    // Heureka / Zboží formáty (Číslo značí dny dodání)
    if (!isNaN(Number(clean))) {
      const days = parseInt(clean, 10);
      if (days === 0) return 'in stock';
      if (days > 0 && days <= 14) return 'backorder'; 
      if (days > 14) return 'preorder';
      if (days < 0) return 'out of stock';
    }

    // Anglické formáty (Google)
    if (clean.includes('in stock') || clean === 'in_stock' || clean === 'instock') return 'in stock';
    if (clean.includes('out of stock') || clean === 'out_of_stock' || clean === 'outofstock') return 'out of stock';
    if (clean.includes('preorder') || clean === 'pre-order' || clean === 'pre_order') return 'preorder';
    if (clean.includes('backorder') || clean === 'back-order' || clean === 'back_order') return 'backorder';

    // České, Polské a Německé lokální stavy
    if (clean.includes('skladem') || clean.includes('dostępny') || clean.includes('auf lager')) return 'in stock';
    if (clean.includes('vyprodáno') || clean.includes('niedostępny') || clean.includes('ausverkauft')) return 'out of stock';

    return 'in stock'; // Fallback
  }
}
