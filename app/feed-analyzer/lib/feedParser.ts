import { ProductFeedItem } from './feedTypes';

export class FeedParser {
  async parse(input: File | string): Promise<ProductFeedItem[]> {
    const xmlText = typeof input === 'string' ? await this.fetchFeed(input) : await input.text();
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    const items = Array.from(xmlDoc.querySelectorAll('item, entry, product, SHOPITEM, offer'));

    return items.map(item => {
      const rawAvailability = this.getMultiValue(item, ['DELIVERY_DATE', 'g:availability', 'availability', 'avail']);
      
      return {
        id: this.getMultiValue(item, ['ITEM_ID', 'g:id', 'id', 'id_product']),
        title: this.getMultiValue(item, ['PRODUCTNAME', 'PRODUCT', 'g:title', 'title', 'name']),
        description: this.getMultiValue(item, ['DESCRIPTION', 'g:description', 'description', 'desc']),
        link: this.getMultiValue(item, ['URL', 'g:link', 'link', 'url']),
        image_link: this.getMultiValue(item, ['IMGURL', 'g:image_link', 'image_link', 'image']),
        price: this.getMultiValue(item, ['PRICE_VAT', 'PRICE', 'g:price', 'price']),
        
        // Matchuje interface: 'in stock' | 'out of stock' | 'preorder' | 'backorder' | ''
        availability: this.formatAvailability(rawAvailability) as any,
        
        brand: this.getMultiValue(item, ['MANUFACTURER', 'g:brand', 'brand', 'producer']),
        gtin: this.getMultiValue(item, ['EAN', 'g:gtin', 'gtin', 'ean_code']),
        mpn: this.getMultiValue(item, ['PRODUCTNO', 'g:mpn', 'mpn']),
        google_product_category: this.getMultiValue(item, ['CATEGORYTEXT', 'g:google_product_category', 'category']),
        
        condition: 'new',
        color: this.getMultiValue(item, ['g:color', 'color']),
        size: this.getMultiValue(item, ['g:size', 'size']),
      };
    });
  }

  private formatAvailability(val: string): string {
    const v = val.toLowerCase();
    if (v === '0' || v.includes('in stock') || v.includes('skladem')) return 'in stock';
    if (v.includes('out of stock') || v.includes('vypredané')) return 'out of stock';
    if (v.includes('preorder')) return 'preorder';
    if (v.includes('backorder')) return 'backorder';
    return ''; 
  }

  private async fetchFeed(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Nebyl možný přístup k URL feedu.');
    return await response.text();
  }

  private getMultiValue(parent: Element, selectors: string[]): string {
    for (const selector of selectors) {
      const element = parent.getElementsByTagName(selector)[0] || parent.querySelector(selector);
      if (element && element.textContent) return element.textContent.trim();
    }
    return '';
  }
}
