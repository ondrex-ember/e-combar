import { ProductFeedItem } from './feedTypes';

export class FeedParser {
  /**
   * Hlavní metoda pro zpracování feedu (z File nebo URL)
   */
  async parse(input: File | string): Promise<ProductFeedItem[]> {
    const xmlText = typeof input === 'string' ? await this.fetchFeed(input) : await input.text();
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    // Hledáme kontejnery produktů: SHOPITEM (CZ/SK), offer (PL), item (Google/DE), entry (Atom)
    const items = Array.from(xmlDoc.querySelectorAll('item, entry, product, SHOPITEM, offer'));

    return items.map(item => {
      return {
        id: this.getMultiValue(item, ['ITEM_ID', 'g:id', 'id', 'id_product']),
        title: this.getMultiValue(item, ['PRODUCTNAME', 'PRODUCT', 'g:title', 'title', 'name', 'productname']),
        description: this.getMultiValue(item, ['DESCRIPTION', 'g:description', 'description', 'desc', 'summary']),
        link: this.getMultiValue(item, ['URL', 'g:link', 'link', 'url']),
        image_link: this.getMultiValue(item, ['IMGURL', 'g:image_link', 'image_link', 'image', 'imageurl', 'img_url']),
        price: this.getMultiValue(item, ['PRICE_VAT', 'PRICE', 'g:price', 'price', 'brutto_price']),
        brand: this.getMultiValue(item, ['MANUFACTURER', 'g:brand', 'brand', 'producer', 'manufacturer']),
        category: this.getMultiValue(item, ['CATEGORYTEXT', 'g:google_product_category', 'category', 'cat', 'type']),
        ean: this.getMultiValue(item, ['EAN', 'g:gtin', 'gtin', 'ean_code'])
      };
    });
  }

  /**
   * Pomocná metoda pro stažení feedu z URL (řešíme přes proxy, abychom se vyhnuli CORS)
   */
  private async fetchFeed(url: string): Promise<string> {
    try {
      // Použijeme tvou existující API routu pro stažení, pokud ji máš, 
      // nebo prostý fetch (pokud server cíle dovoluje CORS)
      const response = await fetch(url);
      if (!response.ok) throw new Error('Nebyl možný přístup k URL feedu.');
      return await response.text();
    } catch (error) {
      console.error('Chyba při stahování feedu:', error);
      throw new Error('Nepodařilo se stáhnout XML z URL. Možná ochrana serveru (CORS).');
    }
  }

  /**
   * Pomocná metoda pro prohledání více možných tagů (aliasy)
   */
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
}
