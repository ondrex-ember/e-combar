import { ProductFeedItem } from './feedTypes';

export class FeedParser {
  async parse(input: File | string): Promise<ProductFeedItem[]> {
    const xmlText = typeof input === 'string' ? await this.fetchFeed(input) : await input.text();
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    const items = Array.from(xmlDoc.querySelectorAll('item, entry, product, SHOPITEM, offer'));

    return items.map(item => {
      // Speciální logika pro dostupnost (Heureka používá čísla, Google text)
      const rawAvailability = this.getMultiValue(item, ['DELIVERY_DATE', 'g:availability', 'availability', 'avail', 'stock_status']);
      
      return {
        id: this.getMultiValue(item, ['ITEM_ID', 'g:id', 'id', 'id_product']),
        title: this.getMultiValue(item, ['PRODUCTNAME', 'PRODUCT', 'g:title', 'title', 'name', 'productname']),
        description: this.getMultiValue(item, ['DESCRIPTION', 'g:description', 'description', 'desc', 'summary']),
        link: this.getMultiValue(item, ['URL', 'g:link', 'link', 'url']),
        image_link: this.getMultiValue(item, ['IMGURL', 'g:image_link', 'image_link', 'image', 'imageurl', 'img_url']),
        price: this.getMultiValue(item, ['PRICE_VAT', 'PRICE', 'g:price', 'price', 'brutto_price']),
        brand: this.getMultiValue(item, ['MANUFACTURER', 'g:brand', 'brand', 'producer', 'manufacturer']),
        category: this.getMultiValue(item, ['CATEGORYTEXT', 'g:google_product_category', 'category', 'cat', 'type']),
        ean: this.getMultiValue(item, ['EAN', 'g:gtin', 'gtin', 'ean_code']),
        
        // Tady doplňujeme chybějící pole, které TypeScript vyžadoval:
        availability: this.formatAvailability(rawAvailability)
      };
    });
  }

  /**
   * Pomocná metoda pro sjednocení formátu dostupnosti
   */
  private formatAvailability(val: string): string {
    if (!val) return 'unknown';
    // Pokud je to Heureka "0", znamená to skladem
    if (val === '0') return 'in stock';
    // Pokud je to číslo > 0, je to počet dní
    if (!isNaN(Number(val))) return `delivery in ${val} days`;
    return val.toLowerCase();
  }

  private async fetchFeed(url: string): Promise<string> {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Nebyl možný přístup k URL feedu.');
      return await response.text();
    } catch (error) {
      console.error('Chyba při stahování feedu:', error);
      throw new Error('Nepodařilo se stáhnout XML z URL. Možná ochrana serveru (CORS).');
    }
  }

  private getMultiValue(parent: Element, selectors: string[]): string {
    for (const selector of selectors) {
      const element = parent.getElementsByTagName(selector)[0] || parent.querySelector(selector);
      if (element && element.textContent) {
        return element.textContent.trim();
      }
    }
    return '';
  }
}
