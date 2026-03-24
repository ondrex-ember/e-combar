'use client'
import { useState } from 'react'

interface AggregatedMetrics {
  impr: number;
  clicks: number;
  cost: number;
  conv: number;
  rev: number;
  adCount: number;
}

interface CustomCategory {
  id: string;
  name: string;
  keywords: string[];
  color: string; // For UI theming
}

interface CategoryMetrics extends AggregatedMetrics {
  categoryName: string;
}

interface CalculatedMetrics {
  ctr: number;
  cpc: number;
  cpm: number;
  convRate: number;
  roas: number;
}

interface CampaignData extends AggregatedMetrics {
  name: string;
}

interface AssetPerformance {
  text: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  cpa: number;
  cost: number;
}

interface PositionPerformance {
  position: number;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  adCount: number;
}

interface LengthBucket {
  range: string;
  minLength: number;
  maxLength: number;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  adCount: number;
}

interface CTAPerformance {
  cta: string;
  category: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  adCount: number;
}

interface NumbersAnalysis {
  hasNumbers: boolean;
  label: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  adCount: number;
}

interface QuestionAnalysis {
  isQuestion: boolean;
  label: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  adCount: number;
}

interface AdStrengthAnalysis {
  strength: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  cost: number;
  cpa: number;
  adCount: number;
}

interface USPAnalysis {
  usp: string;
  category: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  adCount: number;
}

interface AssetCombination {
  headline: string;
  description: string;
  clicks: number;
  impr: number;
  ctr: number;
  convRate: number;
  conversions: number;
  cost: number;
  cpa: number;
}

interface BudgetInsight {
  type: 'wasted' | 'scaling';
  assetText: string;
  assetType: 'headline' | 'description';
  clicks: number;
  cost: number;
  conversions: number;
  convRate: number;
  cpa: number;
  recommendation: string;
}

interface ReportMetadata {
  dateRange: string;
  currency: string;
  totalRows: number;
  hasConversions: boolean;
  hasRevenue: boolean;
  revenueSource: 'roas' | 'conv_value' | 'none';
  hasPositions: boolean;
  hasAdStrength: boolean;
}

interface CampaignTypeData {
  name: string;
  label: string;
  data: AggregatedMetrics;
}

export default function AdsAnalyzerPage() {
  const [campaigns, setCampaigns] = useState<CampaignData[]>([])
  const [toneByType, setToneByType] = useState<Record<string, Record<string, AggregatedMetrics>>>({})
  const [topHeadlines, setTopHeadlines] = useState<AssetPerformance[]>([])
  const [topDescriptions, setTopDescriptions] = useState<AssetPerformance[]>([])
  const [headlinePositions, setHeadlinePositions] = useState<PositionPerformance[]>([])
  const [headlineLengths, setHeadlineLengths] = useState<LengthBucket[]>([])
  const [ctaPerformance, setCtaPerformance] = useState<CTAPerformance[]>([])
  const [numbersAnalysis, setNumbersAnalysis] = useState<NumbersAnalysis[]>([])
  const [questionAnalysis, setQuestionAnalysis] = useState<QuestionAnalysis[]>([])
  const [adStrengthData, setAdStrengthData] = useState<AdStrengthAnalysis[]>([])
  const [uspAnalysis, setUspAnalysis] = useState<USPAnalysis[]>([])
  const [topCombinations, setTopCombinations] = useState<AssetCombination[]>([])
  const [budgetInsights, setBudgetInsights] = useState<BudgetInsight[]>([])
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([
    { id: '1', name: '', keywords: [], color: 'purple' },
    { id: '2', name: '', keywords: [], color: 'blue' },
    { id: '3', name: '', keywords: [], color: 'pink' }
  ])
  const [detectedBrands, setDetectedBrands] = useState<string[]>([])
  const [categoryDetectionMode, setCategoryDetectionMode] = useState<'manual' | 'combined'>('manual')
  const [categoryByType, setCategoryByType] = useState<Record<string, Record<string, AggregatedMetrics>>>({})
  const [bestToneExamples, setBestToneExamples] = useState<Record<string, Record<string, { headline: string, convRate: number }>>>({})
  const [bestCategoryExamples, setBestCategoryExamples] = useState<Record<string, Record<string, { headline: string, convRate: number }>>>({})
  const [metadata, setMetadata] = useState<ReportMetadata | null>(null)
  const [error, setError] = useState<string>('')
  const [status, setStatus] = useState<string>('')

  // === MULTI-LANGUAGE SEMANTIC DICTIONARIES ===
  
  // Factual patterns (numbers, specs, technical terms)
  const rxFactual = /\d+|(xxl|xl|cm|mm|ml|kg|lb|oz|%|€|£|czk|eur|usd|pln|huf|ron|sek|nok|dkk|sleva|discount|rabatt|descuento|sconto|reducere|zniżka|kedvezmény|sale|zdarma|free|gratis|gratuito|gratuit|stran|strana|pages|seiten|páginas|pagine|kus|ks|pieces|pezzi|formato|format|rozměr|rozměry|wymiary|size|größe|taille|tamaño|dimensioni|kvalit|quality|qualität|qualité|calidad|qualità|jakość|minőség|garanc|guarantee|garantie|garantía|garanzia|gwarancja|certifik|certificat|certificate|zertifikat|rychl|fast|schnell|rapide|rápido|veloce|szybki|gyors|dodání|doručen|delivery|lieferung|livraison|entrega|consegna|dostawa|szállítás|levn|cheap|günstig|bon marché|barato|economico|tani|olcsó|cena|price|preis|prix|precio|prezzo|cena|ár)/gi;

  // Emotional patterns (feelings, relationships, memories)
  const emotionalPatterns = {
    cs: /(radost|vzpomín|zážit|lásk|dárek|rodin|úsměv|potěš|chvíl|krásn|srdc|překvap|slz|štěst|emoc|úžas|miluj|daruj|spolu|blízk|neopakovatel|jedinečn|osobn|originál|skvěl)/gi,
    en: /(joy|memor|experienc|love|gift|family|smile|moment|beautiful|heart|surpris|tear|happ|emotion|amazing|wonderful|special|unique|personal|original|great|together|beloved)/gi,
    de: /(freude|erinnerung|erlebnis|liebe|geschenk|familie|lächeln|moment|schön|herz|überraschung|träne|glück|emotion|erstaunlich|wunderbar|besonders|einzigartig|persönlich|original|toll|zusammen)/gi,
    it: /(gioia|ricord|esperienza|amore|regalo|famiglia|sorriso|momento|bello|cuore|sorpresa|lacrima|felicità|emozione|meraviglioso|speciale|unico|personale|originale|grande|insieme)/gi,
    es: /(alegría|recuerdo|experiencia|amor|regalo|familia|sonrisa|momento|hermoso|corazón|sorpresa|lágrima|felicidad|emoción|asombroso|maravilloso|especial|único|personal|original|genial|juntos)/gi,
    ro: /(bucurie|amintire|experiență|iubire|cadou|familie|zâmbet|moment|frumos|inimă|surpriză|lacrimă|fericire|emoție|uimitor|minunat|special|unic|personal|original|grozav|împreună)/gi,
    pl: /(radość|wspomnienie|przeżycie|miłość|prezent|rodzina|uśmiech|chwila|piękny|serce|niespodzianka|łza|szczęście|emocja|niesamowity|wspaniały|wyjątkowy|unikalny|osobisty|oryginalny|świetny|razem)/gi,
    sk: /(radosť|spomienka|zážitok|láska|darček|rodina|úsmev|chvíľa|krásny|srdce|prekvapenie|slza|šťastie|emócia|úžasný|obdivuhodný|špeciálny|jedinečný|osobný|originálny|skvelý|spolu)/gi,
    hu: /(öröm|emlék|élmény|szerelem|ajándék|család|mosoly|pillanat|gyönyörű|szív|meglepetés|könny|boldogság|érzelem|csodálatos|különleges|egyedi|személyes|eredeti|nagyszerű|együtt)/gi,
    no: /(glede|minne|opplevelse|kjærlighet|gave|familie|smil|øyeblikk|vakker|hjerte|overraskelse|tåre|lykke|følelse|fantastisk|vidunderlig|spesiell|unik|personlig|original|flott|sammen)/gi,
    sv: /(glädje|minne|upplevelse|kärlek|gåva|familj|leende|ögonblick|vacker|hjärta|överraskning|tår|lycka|känsla|fantastisk|underbar|speciell|unik|personlig|original|härlig|tillsammans)/gi,
    da: /(glæde|erindring|oplevelse|kærlighed|gave|familie|smil|øjeblik|smuk|hjerte|overraskelse|tåre|lykke|følelse|fantastisk|vidunderlig|speciel|unik|personlig|original|skøn|sammen)/gi
  };

  // Brand terms for analysis (CEWE specific + generic brand indicators)
  const brandPatterns = /(cewe|fotokniha|fotolab|fotoobrazy|fotokalendář|fotoplátno|fotopuzzle|fotodárky|brand|značka|marke|marca|marchio|marka|márka)/gi;

  const analyzeTone = (text: string): 'Factual' | 'Emotional' | 'Mixed' => {
    const factualScore = (text.match(rxFactual) || []).length;
    
    // Combine all language emotional patterns
    let emotionalScore = 0;
    Object.values(emotionalPatterns).forEach(pattern => {
      emotionalScore += (text.match(pattern) || []).length;
    });

    if (factualScore === emotionalScore) return 'Mixed';
    return factualScore > emotionalScore ? 'Factual' : 'Emotional';
  }

  const analyzeBrand = (text: string): 'Brand' | 'Non-Brand' => {
    const brandScore = (text.match(brandPatterns) || []).length;
    return brandScore > 0 ? 'Brand' : 'Non-Brand';
  }

  // Extract brand from domain
  const extractBrandFromURL = (url: string): string | null => {
    if (!url || url === '--') return null;
    try {
      const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
      const domain = urlObj.hostname.toLowerCase();
      
      // Remove www., shop., store. etc
      const cleanDomain = domain.replace(/^(www|shop|store|order|buy)\./i, '');
      
      // Extract brand name (first part before TLD)
      // e.g., cewe.pl → cewe, nike.com → nike
      const brandMatch = cleanDomain.match(/^([a-z0-9-]+)\./i);
      return brandMatch ? brandMatch[1] : null;
    } catch {
      return null;
    }
  }

  // Improved category analysis using custom categories
  const analyzeCategoryMatch = (headlines: string[], detectedBrandsLocal: string[] = []): string => {
    // Get all active categories (those with name and keywords)
    const activeCategories = customCategories.filter(c => c.name && c.keywords.length > 0);
    
    // Use local detected brands (passed from parsing loop) or state (for re-renders)
    const effectiveBrands = detectedBrandsLocal.length > 0 ? detectedBrandsLocal : detectedBrands;
    
    // If no categories defined, use detected brands as fallback "Brand" category
    if (activeCategories.length === 0 && effectiveBrands.length > 0) {
      const headlineText = headlines.join(' ').toLowerCase();
      const hasBrand = effectiveBrands.some(kw => headlineText.includes(kw.toLowerCase()));
      return hasBrand ? 'Brand' : 'Non-Brand';
    }
    
    // If no categories and no detected brands, return Uncategorized
    if (activeCategories.length === 0) {
      return 'Uncategorized';
    }
    
    // Prepare keywords based on detection mode
    const headlineText = headlines.join(' ').toLowerCase();
    
    // Check each category in order
    for (const category of activeCategories) {
      let keywords = category.keywords;
      
      // If combined mode and this is first category, merge with detected brands
      if (categoryDetectionMode === 'combined' && category.id === '1' && effectiveBrands.length > 0) {
        keywords = [...keywords, ...effectiveBrands];
      }
      
      // Check if any keyword matches
      const hasMatch = keywords.some(kw => headlineText.includes(kw.toLowerCase()));
      if (hasMatch) {
        return category.name;
      }
    }
    
    // No match found
    return 'Uncategorized';
  }

  const getCampaignType = (campaignName: string): 'CW' | 'ST' | 'GN' | 'Other' => {
    const upper = campaignName.toUpperCase();
    
    // Brand campaigns - CW prefix or brand-related keywords
    const brandPatterns = [
      /^CW[\s_\-|]/i,           // CW prefix
      /\bBRAND\b/i,             // Brand keyword
      /\bCEWE\b/i,              // CEWE brand
      /\bBRD\b/i,               // BRD abbreviation
      /\bZNACKA\b/i,            // Značka (CZ)
      /\bZNAčKA\b/i,            // Značka (with accent)
      /\bMARKA\b/i,             // Marka (SK/PL)
      /\bMARQUE\b/i,            // Marque (FR)
      /\bMARCA\b/i              // Marca (IT/ES)
    ];
    
    // Strategic campaigns - ST prefix or strategic keywords
    const strategicPatterns = [
      /^ST[\s_\-|]/i,           // ST prefix
      /\bSTRATEGIC\b/i,         // Strategic (EN)
      /\bSTRATEGICKE\b/i,       // Strategické (CZ)
      /\bSTRATEGICKÉ\b/i,       // Strategické (with accent)
      /\bSTRATEGICKY\b/i,       // Strategický (CZ variant)
      /\bSTR\b/i,               // STR abbreviation
      /\bSTRAT\b/i,             // STRAT abbreviation
      /\bSTRATEGY\b/i,          // Strategy (EN)
      /\bSTRATEGIE\b/i,         // Strategie (CZ/DE)
      /\bSTRATEGIA\b/i          // Strategia (SK/PL/IT)
    ];
    
    // Generic campaigns - GN prefix or generic keywords
    const genericPatterns = [
      /^GN[\s_\-|]/i,           // GN prefix
      /\bGENERIC\b/i,           // Generic (EN)
      /\bGENERAL\b/i,           // General (EN/ES)
      /\bOBECNE\b/i,            // Obecné (CZ)
      /\bOBECNÉ\b/i,            // Obecné (with accent)
      /\bOBECNY\b/i,            // Obecný (CZ variant)
      /\bOBECNA\b/i,            // Obecná (CZ feminine)
      /\bALLGEMEIN\b/i,         // Allgemein (DE)
      /\bGENERALE\b/i,          // Generale (IT)
      /\bGENERICKY\b/i,         // Generický (SK)
      /\bGENERALNY\b/i          // Generalny (PL)
    ];
    
    // Check brand patterns first (highest priority)
    if (brandPatterns.some(pattern => pattern.test(upper))) {
      return 'CW';
    }
    
    // Check strategic patterns
    if (strategicPatterns.some(pattern => pattern.test(upper))) {
      return 'ST';
    }
    
    // Check generic patterns
    if (genericPatterns.some(pattern => pattern.test(upper))) {
      return 'GN';
    }
    
    return 'Other';
  }

  // CTA Detection
  const detectCTA = (text: string): { found: boolean; cta: string; category: string } => {
    const ctaPatterns = [
      // Action CTAs
      { pattern: /\b(kup|buy|koupit|kupit|kupte|purchase|acheter|kaufen|comprar|comprare|kupić|vásárol)\b/gi, cta: 'Buy', category: 'Action' },
      { pattern: /\b(objedn[aá]|order|bestell|commander|ordenar|ordinare|zamów|rendel)\b/gi, cta: 'Order', category: 'Action' },
      { pattern: /\b(st[aá]hn|download|télécharger|herunterladen|descargar|scaricare|pobierz|letölt)\b/gi, cta: 'Download', category: 'Action' },
      { pattern: /\b(zavolej|call|appel|anruf|llamar|chiama|zadzwoń|hívás)\b/gi, cta: 'Call', category: 'Action' },
      { pattern: /\b(registr|register|enregistr|registrier|registrar|registra|zarejestruj|regisztrál)\b/gi, cta: 'Register', category: 'Action' },
      
      // Discovery CTAs
      { pattern: /\b(zjisti|learn|discover|découvr|entdeck|descubr|scopr|dowiedz|tudj meg)\b/gi, cta: 'Learn', category: 'Discovery' },
      { pattern: /\b(najd|find|trouv|find|encuentra|trova|znajdź|találd)\b/gi, cta: 'Find', category: 'Discovery' },
      { pattern: /\b(podívej|view|voir|anseh|ver|guarda|zobacz|nézd)\b/gi, cta: 'View', category: 'Discovery' },
      { pattern: /\b(zkus|try|essai|versuch|prueba|prova|spróbuj|próbáld)\b/gi, cta: 'Try', category: 'Discovery' },
      
      // Engagement CTAs
      { pattern: /\b(začni|start|commence|beginn|empez|inizia|zacznij|kezdd)\b/gi, cta: 'Start', category: 'Engagement' },
      { pattern: /\b(vytvoř|create|cré|erstell|crear|crea|utwórz|hozz létre)\b/gi, cta: 'Create', category: 'Engagement' },
      { pattern: /\b(získej|get|obtenir|erhalten|obtener|ottieni|zdobądź|szerezz)\b/gi, cta: 'Get', category: 'Engagement' }
    ];

    for (const { pattern, cta, category } of ctaPatterns) {
      if (pattern.test(text)) {
        return { found: true, cta, category };
      }
    }
    
    return { found: false, cta: 'None', category: 'None' };
  }

  // Numbers Detection
  const hasNumbers = (text: string): boolean => {
    return /\d+/.test(text) || /%|€|$|£|Kč|zł|Ft|lei|kr/.test(text);
  }

  // Question Detection
  const isQuestion = (text: string): boolean => {
    return /\?/.test(text) || /^(hled[aá]|need|want|cherch|such|busca|cerc|szuka|keres|jak|how|co|what|kdy|when|pro[cč]|why)/i.test(text);
  }

  // USP Detection
  const detectUSP = (text: string): { found: boolean; usp: string; category: string } => {
    const uspPatterns = [
      // Shipping & Delivery
      { pattern: /\b(zdarma.*doprav|free.*ship|free.*deliver|livraison.*gratuit|kostenlos.*versand|envío.*gratis|spedizione.*gratuita|darmowa.*dostawa|ingyenes.*szállítás)\b/gi, usp: 'Free Shipping', category: 'Delivery' },
      { pattern: /\b(expresn|express|rapide|schnell|rápido|veloce|szybk|gyors)\b/gi, usp: 'Fast Delivery', category: 'Delivery' },
      { pattern: /\b(doručen|deliver|livraison|lieferung|entrega|consegna|dostawa|szállítás)\b/gi, usp: 'Delivery', category: 'Delivery' },
      
      // Quality & Guarantee
      { pattern: /\b(garanc|guarantee|garantie|garantía|garanzia|gwarancja)\b/gi, usp: 'Guarantee', category: 'Quality' },
      { pattern: /\b(kvalit|quality|qualité|qualität|calidad|qualità|jakość|minőség)\b/gi, usp: 'Quality', category: 'Quality' },
      { pattern: /\b(100%|prémio|premium|prémi|hochwerti)\b/gi, usp: 'Premium', category: 'Quality' },
      
      // Price & Value
      { pattern: /\b(slev|discount|rabat|descuento|sconto|zniżka|kedvezmény)\b/gi, usp: 'Discount', category: 'Price' },
      { pattern: /\b(levn|cheap|bon marché|günstig|barato|economico|tani|olcsó)\b/gi, usp: 'Low Price', category: 'Price' },
      { pattern: /\b(cena|price|prix|preis|precio|prezzo|ár)\b/gi, usp: 'Price', category: 'Price' }
    ];

    for (const { pattern, usp, category } of uspPatterns) {
      if (pattern.test(text)) {
        return { found: true, usp, category };
      }
    }
    
    return { found: false, usp: 'None', category: 'None' };
  }

  // === CSV PARSER ===
  const parseCSVLine = (text: string, delimiter: string = ',') => {
    let ret = [];
    let inQuote = false;
    let value = '';
    for (let i = 0; i < text.length; i++) {
      let ch = text[i];
      if (inQuote) {
        if (ch === '"') {
          if (i < text.length - 1 && text[i+1] === '"') { value += '"'; i++; } 
          else { inQuote = false; }
        } else { value += ch; }
      } else {
        if (ch === '"') { inQuote = true; } 
        else if (ch === delimiter) { ret.push(value.trim()); value = ''; } 
        else { value += ch; }
      }
    }
    ret.push(value.trim());
    return ret;
  }

  const parseNum = (val: string) => {
    if (!val || val === '--' || val === ' --') return 0;
    // Odstranění uvozovek, procent a všech možných typů mezer (včetně nezlomitelných \xA0)
    let clean = val.replace(/["'%\s\xA0\u202F\u00A0]/g, '');
    
    // EU formát (1234,50)
    if (/,(\d{1,2})$/.test(clean) && !clean.includes('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      // US formát (1,234.50)
      clean = clean.replace(/,/g, '');
    }
    
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : num;
  }

  // === MAIN UPLOAD LOGIC ===
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setStatus('Parsing and analyzing...');
    setError('');

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) return

      try {
        const rows = text.split('\n').filter(r => r.trim() !== '')
        
        // Extract date range and detect currency from first rows
        let dateRange = '';
        let currency = 'CZK';
        
        // Check first 5 rows for date range (commonly on row 2)
        for (let i = 0; i < Math.min(5, rows.length); i++) {
          const row = rows[i];
          // Remove quotes and detect date range
          const cleanRow = row.replace(/['"]/g, '');
          
          // Match various date formats:
          // "October 1, 2025 - December 31, 2025"
          // "1. ledna 2025 - 31. ledna 2026"
          // "1/10/2025 - 31/12/2025"
          const dateMatch = cleanRow.match(/([A-Za-zÁ-ž]+\s+\d{1,2},?\s+\d{4}\s*[-–]\s*[A-Za-zÁ-ž]+\s+\d{1,2},?\s+\d{4})|(\d{1,2}\.?\s*[A-Za-zÁ-ž]+\s+\d{4}\s*[-–]\s*\d{1,2}\.?\s*[A-Za-zÁ-ž]+\s+\d{4})|(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}\s*[-–]\s*\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i);
          if (dateMatch) {
            dateRange = dateMatch[0].trim();
            break; // Stop after first match
          }
        }

        let headerIndex = -1;
        let headers: string[] = [];
        let delimiter = ','; // Výchozí oddělovač
        
        // Find header row and detect delimiter
        for (let i = 0; i < Math.min(15, rows.length); i++) {
          // CZ Google Ads exporty používají středník
          const rowDelimiter = rows[i].includes(';') ? ';' : ',';
          const cols = parseCSVLine(rows[i], rowDelimiter).map(c => c.toLowerCase().trim());
          
          if ((cols.includes('campaign') || cols.includes('kampaň')) && 
              (cols.includes('impressions') || cols.includes('impr.') || cols.includes('zobrazení'))) {
            headerIndex = i;
            headers = cols;
            delimiter = rowDelimiter; // Uložíme zjištěný oddělovač pro další řádky
            
            // Detect currency from header row area
            const currencyMatch = rows[i].match(/\b(czk|eur|usd|gbp|pln|huf|ron|sek|nok|dkk)\b/i);
            if (currencyMatch) {
              currency = currencyMatch[1].toUpperCase();
            }
            break;
          }
        }

        if (headerIndex === -1) throw new Error("Headers missing. Check CSV format.");

        // CZ/EN Mapování
        const colMap = {
          campaign: headers.findIndex(h => h === 'campaign' || h === 'kampaň'),
          impr: headers.findIndex(h => h === 'impressions' || h === 'impr.' || h === 'zobrazení'),
          clicks: headers.findIndex(h => h === 'clicks' || h === 'kliknutí'),
          cost: headers.findIndex(h => h === 'cost' || h === 'cena'),
          conv: headers.findIndex(h => h === 'conversions' || h === 'konverze'),
          convValue: headers.findIndex(h => h === 'conv. value' || h === 'conversion value' || h === 'hodn. konv.'),
          roas: headers.findIndex(h => h === 'roas' || h === 'conv. value / cost' || h === 'hodn. konv. / cena'),
          ctr: headers.findIndex(h => h === 'ctr' || h === 'míra prokliku (ctr)'),
          convRate: headers.findIndex(h => h === 'conv. rate' || h === 'conv rate' || h === 'míra konverze'),
          cpc: headers.findIndex(h => h === 'avg. cpc' || h === 'cpc' || h === 'prům. cpc'),
          currencyCode: headers.findIndex(h => h === 'currency code' || h === 'currency' || h === 'kód měny'),
          adStrength: headers.findIndex(h => h.includes('ad strength') || h.includes('strength') || h.includes('síla reklamy')),
          finalUrl: headers.findIndex(h => h === 'final url' || h === 'final_url' || h === 'cílová url')
        }

        // Detect currency from currency code column if available
        if (colMap.currencyCode !== -1) {
          for (let i = headerIndex + 1; i < Math.min(headerIndex + 10, rows.length); i++) {
            const cols = parseCSVLine(rows[i], delimiter); // Použití detekovaného oddělovače!
            const currencyFromCol = cols[colMap.currencyCode];
            if (currencyFromCol && currencyFromCol.length === 3) {
              currency = currencyFromCol.toUpperCase();
              break;
            }
          }
        }

        if (colMap.campaign === -1 || colMap.impr === -1 || colMap.cost === -1) {
          throw new Error("Missing required columns: Campaign, Impressions, or Cost.");
        }
        if (colMap.clicks === -1) {
          throw new Error("Missing Clicks column - required for CTR calculation.");
        }

        // Find all text columns (Headlines, Descriptions) - EN i CZ podpora
        const headlineCols = headers.reduce((acc, h, idx) => {
          if ((h.includes('headline') || h.includes('nadpis')) && !h.includes('position') && !h.includes('pozice')) acc.push(idx);
          return acc;
        }, [] as number[]);

        // Build map of headline columns to their position columns (EN i CZ podpora)
        const headlinePositionMap = new Map<number, number>();
        headers.forEach((h, idx) => {
          const match = h.match(/(?:headline\s+(\d+)\s+position|pozice\s+nadpisu\s+(?:č\.\s*)?(\d+))/i);
          if (match) {
            const num = parseInt(match[1] || match[2]);
            const headlineCol = headers.findIndex((hh) => {
              const hMatch = hh.match(/^(?:headline\s+(\d+)|nadpis\s+(?:č\.\s*)?(\d+))$/i);
              return hMatch && parseInt(hMatch[1] || hMatch[2]) === num;
            });
            if (headlineCol !== -1) headlinePositionMap.set(headlineCol, idx);
          }
        });

        // Hledání popisků (EN i CZ)
        const descriptionCols = headers.reduce((acc, h, idx) => {
          if ((h.includes('description') || h.includes('popis')) && !h.includes('position') && !h.includes('pozice')) acc.push(idx);
          return acc;
        }, [] as number[]);
        // Build map of headline columns to their position columns
        const headlinePositionMap = new Map<number, number>();
        headers.forEach((h, idx) => {
          if (h.includes('headline') && h.includes('position')) {
            // Extract number from "Headline 1 position" -> 1
            const match = h.match(/headline\s+(\d+)\s+position/i);
            if (match) {
              const num = parseInt(match[1]);
              // Find corresponding headline column
              const headlineCol = headers.findIndex((hh, hhIdx) => {
                const hMatch = hh.match(/^headline\s+(\d+)$/i);
                return hMatch && parseInt(hMatch[1]) === num;
              });
              if (headlineCol !== -1) {
                headlinePositionMap.set(headlineCol, idx);
              }
            }
          }
        });
        
        console.log('Position map size:', headlinePositionMap.size, 'headline cols:', headlineCols.length);
        
        // Track ROAS format for first few rows (debugging)
        let roasFormatDetected = '';
        let roasSampleChecked = false;
        
        // Auto-detect brand keywords from URLs (if user hasn't provided any categories)
        const detectedBrandSet = new Set<string>();
        const hasActiveCategories = customCategories.some(c => c.name && c.keywords.length > 0);
        let detected: string[] = []; // Local detected brands array for immediate use
        
        if (!hasActiveCategories && colMap.finalUrl !== -1) {
          // Sample first 50 rows to detect brands from URLs
          for (let i = headerIndex + 1; i < Math.min(headerIndex + 50, rows.length); i++) {
            const cols = parseCSVLine(rows[i], delimiter);
            const url = cols[colMap.finalUrl];
            if (url && url !== '--') {
              const brand = extractBrandFromURL(url);
              if (brand && brand.length > 2) { // Min 3 chars
                detectedBrandSet.add(brand);
              }
            }
          }
          
          // Set detected brands (max 5 unique)
          detected = Array.from(detectedBrandSet).slice(0, 5);
          if (detected.length > 0) {
            console.log('Auto-detected brands from URLs:', detected);
            setDetectedBrands(detected); // Also update state for UI
          }
        }

        const descriptionCols = headers.reduce((acc, h, idx) => {
          if (h.includes('description') && !h.includes('position')) acc.push(idx);
          return acc;
        }, [] as number[]);

        // Validate required columns
        if (colMap.campaign === -1 || colMap.impr === -1 || colMap.cost === -1) {
          throw new Error("Missing required columns: Campaign, Impressions, or Cost.");
        }

        if (colMap.clicks === -1) {
          throw new Error("Missing Clicks column - required for CTR calculation.");
        }

        // Check if we can calculate ROAS (need either ROAS column or Conv. value)
        const canCalculateROAS = colMap.roas !== -1 || colMap.convValue !== -1;
        
        // Optional: warn if conversions missing but don't block
        const hasConversions = colMap.conv !== -1;

        const campMap = new Map<string, CampaignData>();
        
        // Nested structure: toneByType[CW][Factual] = metrics
        const toneByType: Record<string, Record<string, AggregatedMetrics>> = {
          CW: {
            Factual: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Emotional: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Mixed: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          },
          ST: {
            Factual: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Emotional: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Mixed: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          },
          GN: {
            Factual: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Emotional: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Mixed: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          },
          Other: {
            Factual: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Emotional: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            Mixed: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          }
        };

        // Dynamic category structure based on custom categories
        // categoryByType[CW][Shop Brand] = metrics
        const categoryByType: Record<string, Record<string, AggregatedMetrics>> = {};
        const campaignTypes = ['CW', 'ST', 'GN', 'Other'];
        
        // Get active category names
        const activeCategoryNames = customCategories
          .filter(c => c.name && c.keywords.length > 0)
          .map(c => c.name);
        
        // If no custom categories but we have detected brands, use Brand/Non-Brand
        if (activeCategoryNames.length === 0 && detected.length > 0) {
          activeCategoryNames.push('Brand', 'Non-Brand');
        } else if (activeCategoryNames.length === 0) {
          // No categories and no detected brands - use Uncategorized
          activeCategoryNames.push('Uncategorized');
        } else {
          // Has custom categories - also include Uncategorized for unmatched
          activeCategoryNames.push('Uncategorized');
        }
        
        // Initialize structure
        campaignTypes.forEach(type => {
          categoryByType[type] = {};
          activeCategoryNames.forEach(catName => {
            categoryByType[type][catName] = { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 };
          });
        });

        // Best examples tracking for Tone and Category cards
        const bestToneExamples: Record<string, Record<string, { headline: string, convRate: number }>> = {};
        const bestCategoryExamples: Record<string, Record<string, { headline: string, convRate: number }>> = {};
        
        // Initialize best examples structures
        campaignTypes.forEach(type => {
          bestToneExamples[type] = { Factual: { headline: '', convRate: 0 }, Emotional: { headline: '', convRate: 0 }, Mixed: { headline: '', convRate: 0 } };
          bestCategoryExamples[type] = {};
          activeCategoryNames.forEach(catName => {
            bestCategoryExamples[type][catName] = { headline: '', convRate: 0 };
          });
        });

        // Asset tracking
        const headlineMap = new Map<string, { clicks: number, impr: number, cost: number, conv: number }>();
        const descriptionMap = new Map<string, { clicks: number, impr: number, cost: number, conv: number }>();
        
        // Position tracking
        const positionMap = new Map<number, { clicks: number, impr: number, conv: number, adCount: number }>();
        
        // Length tracking
        const lengthMap = new Map<string, { clicks: number, impr: number, conv: number, adCount: number }>();
        
        // CTA tracking
        const ctaMap = new Map<string, { clicks: number, impr: number, conv: number, category: string, adCount: number }>();
        
        // Numbers tracking
        const numbersMap = new Map<boolean, { clicks: number, impr: number, conv: number, adCount: number }>();
        numbersMap.set(true, { clicks: 0, impr: 0, conv: 0, adCount: 0 });
        numbersMap.set(false, { clicks: 0, impr: 0, conv: 0, adCount: 0 });
        
        // Question tracking
        const questionMap = new Map<boolean, { clicks: number, impr: number, conv: number, adCount: number }>();
        questionMap.set(true, { clicks: 0, impr: 0, conv: 0, adCount: 0 });
        questionMap.set(false, { clicks: 0, impr: 0, conv: 0, adCount: 0 });
        
        // USP tracking
        const uspMap = new Map<string, { clicks: number, impr: number, conv: number, category: string, adCount: number }>();
        
        // Ad Strength tracking
        const adStrengthMap = new Map<string, { clicks: number, impr: number, conv: number, cost: number, adCount: number }>();
        
        // Asset Combinations tracking (headline+description pairs)
        const combinationsMap = new Map<string, { headline: string, description: string, clicks: number, impr: number, conv: number, cost: number }>();

        let processedRows = 0;

        for (let i = headerIndex + 1; i < rows.length; i++) {
          const cols = parseCSVLine(rows[i], delimiter);
          if (cols.length < 5) continue;
          
          const campName = cols[colMap.campaign];
          if (!campName || campName.toLowerCase().includes('total:')) continue;

          const impr = parseNum(cols[colMap.impr]);
          const clicks = parseNum(cols[colMap.clicks]);
          const cost = parseNum(cols[colMap.cost]);
          const conv = colMap.conv !== -1 ? parseNum(cols[colMap.conv]) : 0;
          
          // Calculate revenue from either ROAS column or Conv. value
          let rev = 0;
          if (colMap.roas !== -1) {
            // ROAS column exists - need to detect format
            const roasRaw = cols[colMap.roas];
            if (roasRaw && roasRaw !== '--') {
              let roasValue = parseNum(roasRaw);
              
              // Detect format:
              // 1. If contains '%' symbol → definitely percentage
              // 2. If value > 50, likely percentage (normal ROAS rarely exceeds 50x)
              // 3. Otherwise, treat as multiplier
              const hasPercent = roasRaw.includes('%');
              const likelyPercent = roasValue > 50;
              
              if (hasPercent || likelyPercent) {
                roasValue = roasValue / 100; // Convert 366% to 3.66
              }
              
              // Log format detection (first occurrence only)
              if (!roasSampleChecked && roasValue > 0) {
                roasFormatDetected = hasPercent 
                  ? `Percentage format (${roasRaw} → ${roasValue.toFixed(2)}x)` 
                  : likelyPercent 
                  ? `Assumed percentage (${roasRaw} → ${roasValue.toFixed(2)}x)`
                  : `Multiplier format (${roasRaw})`;
                roasSampleChecked = true;
              }
              
              rev = cost * roasValue;
            }
          } else if (colMap.convValue !== -1) {
            // Use Conv. value directly as revenue
            rev = parseNum(cols[colMap.convValue]);
          }

          // Skip rows with no activity
          if (clicks === 0) continue;

          // Collect headline texts
          const headlines = headlineCols.map(idx => cols[idx] || '').filter(h => h && h !== '--' && h.trim() !== '');
          const descriptions = descriptionCols.map(idx => cols[idx] || '').filter(d => d && d !== '--' && d.trim() !== '');

          // Track assets
          headlines.forEach(headline => {
            if (!headlineMap.has(headline)) {
              headlineMap.set(headline, { clicks: 0, impr: 0, cost: 0, conv: 0 });
            }
            const h = headlineMap.get(headline)!;
            h.clicks += clicks;
            h.impr += impr;
            h.cost += cost;
            h.conv += conv;
          });

          descriptions.forEach(description => {
            if (!descriptionMap.has(description)) {
              descriptionMap.set(description, { clicks: 0, impr: 0, cost: 0, conv: 0 });
            }
            const d = descriptionMap.get(description)!;
            d.clicks += clicks;
            d.impr += impr;
            d.cost += cost;
            d.conv += conv;
          });

          // Track headline+description combinations
          // Only track if both exist and have reasonable data
          if (headlines.length > 0 && descriptions.length > 0 && clicks >= 10) {
            // Track top headline with top description
            const topHeadline = headlines[0];
            const topDescription = descriptions[0];
            const comboKey = `${topHeadline}|||${topDescription}`;
            
            if (!combinationsMap.has(comboKey)) {
              combinationsMap.set(comboKey, {
                headline: topHeadline,
                description: topDescription,
                clicks: 0,
                impr: 0,
                conv: 0,
                cost: 0
              });
            }
            const combo = combinationsMap.get(comboKey)!;
            combo.clicks += clicks;
            combo.impr += impr;
            combo.conv += conv;
            combo.cost += cost;
          }

          // Track headline positions
          headlineCols.forEach((headlineColIdx) => {
            const headline = cols[headlineColIdx];
            const positionColIdx = headlinePositionMap.get(headlineColIdx);
            
            if (headline && headline !== '--' && headline.trim() !== '' && positionColIdx !== undefined) {
              const positionValue = cols[positionColIdx];
              const position = parseNum(positionValue);
              
              if (position > 0 && position <= 15) {
                if (!positionMap.has(position)) {
                  positionMap.set(position, { clicks: 0, impr: 0, conv: 0, adCount: 0 });
                }
                const p = positionMap.get(position)!;
                p.clicks += clicks;
                p.impr += impr;
                p.conv += conv;
                p.adCount += 1;
              }
            }
          });

          // Track headline lengths
          headlines.forEach(headline => {
            const length = headline.length;
            let bucket = '';
            
            if (length <= 20) bucket = '0-20';
            else if (length <= 30) bucket = '21-30';
            else if (length <= 40) bucket = '31-40';
            else if (length <= 50) bucket = '41-50';
            else if (length <= 60) bucket = '51-60';
            else bucket = '61+';
            
            if (!lengthMap.has(bucket)) {
              lengthMap.set(bucket, { clicks: 0, impr: 0, conv: 0, adCount: 0 });
            }
            const l = lengthMap.get(bucket)!;
            l.clicks += clicks;
            l.impr += impr;
            l.conv += conv;
            l.adCount += 1;
            
            // Track CTA
            const ctaDetection = detectCTA(headline);
            if (ctaDetection.found) {
              const key = ctaDetection.cta;
              if (!ctaMap.has(key)) {
                ctaMap.set(key, { clicks: 0, impr: 0, conv: 0, category: ctaDetection.category, adCount: 0 });
              }
              const c = ctaMap.get(key)!;
              c.clicks += clicks;
              c.impr += impr;
              c.conv += conv;
              c.adCount += 1;
            }
            
            // Track Numbers
            const hasNum = hasNumbers(headline);
            const n = numbersMap.get(hasNum)!;
            n.clicks += clicks;
            n.impr += impr;
            n.conv += conv;
            n.adCount += 1;
            
            // Track Questions
            const isQ = isQuestion(headline);
            const q = questionMap.get(isQ)!;
            q.clicks += clicks;
            q.impr += impr;
            q.conv += conv;
            q.adCount += 1;
            
            // Track USP
            const uspDetection = detectUSP(headline);
            if (uspDetection.found) {
              const key = uspDetection.usp;
              if (!uspMap.has(key)) {
                uspMap.set(key, { clicks: 0, impr: 0, conv: 0, category: uspDetection.category, adCount: 0 });
              }
              const u = uspMap.get(key)!;
              u.clicks += clicks;
              u.impr += impr;
              u.conv += conv;
              u.adCount += 1;
            }
          });

          // Analyze tone and category
          let adText = [...headlines, ...descriptions].join(' ');
          const tone = analyzeTone(adText);
          const category = analyzeCategoryMatch(headlines, detected); // Use custom category detection with local detected brands
          const campaignType = getCampaignType(campName);
          
          // Debug: Log first few category detections
          if (processedRows < 3) {
            console.log(`Row ${processedRows + 1}: Category="${category}", Headlines="${headlines[0]?.substring(0, 30)}...", Detected brands:`, detected);
          }

          // Aggregate by tone per campaign type
          const toneData = toneByType[campaignType][tone];
          toneData.impr += impr;
          toneData.clicks += clicks;
          toneData.cost += cost;
          toneData.conv += conv;
          toneData.rev += rev;
          toneData.adCount += 1;
          
          // Track best example for this tone
          if (headlines.length > 0 && clicks > 0) {
            const currentConvRate = (conv / clicks) * 100;
            if (currentConvRate > bestToneExamples[campaignType][tone].convRate) {
              bestToneExamples[campaignType][tone] = {
                headline: headlines[0], // Use first headline as example
                convRate: currentConvRate
              };
            }
          }

          // Aggregate by category per campaign type
          if (!categoryByType[campaignType][category]) {
            // Create category on the fly if it doesn't exist (shouldn't happen but safety check)
            categoryByType[campaignType][category] = { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 };
            // Also init best example for this new category
            if (!bestCategoryExamples[campaignType][category]) {
              bestCategoryExamples[campaignType][category] = { headline: '', convRate: 0 };
            }
          }
          const categoryData = categoryByType[campaignType][category];
          categoryData.impr += impr;
          categoryData.clicks += clicks;
          categoryData.cost += cost;
          categoryData.conv += conv;
          categoryData.rev += rev;
          categoryData.adCount += 1;
          
          // Track best example for this category
          if (headlines.length > 0 && clicks > 0) {
            const currentConvRate = (conv / clicks) * 100;
            if (currentConvRate > bestCategoryExamples[campaignType][category].convRate) {
              // Find headline that actually contains category keyword (for Brand/Non-Brand and custom categories)
              let exampleHeadline = headlines[0]; // fallback to first headline
              
              if (category === 'Brand' && detected.length > 0) {
                // Find headline that contains brand keyword
                const brandHeadline = headlines.find(h => 
                  detected.some(kw => h.toLowerCase().includes(kw.toLowerCase()))
                );
                exampleHeadline = brandHeadline || headlines[0];
              } else if (category === 'Non-Brand' && detected.length > 0) {
                // Find headline that does NOT contain brand keyword
                const nonBrandHeadline = headlines.find(h => 
                  !detected.some(kw => h.toLowerCase().includes(kw.toLowerCase()))
                );
                exampleHeadline = nonBrandHeadline || headlines[0];
              } else {
                // For custom categories, find headline with category keyword
                const customCat = customCategories.find(c => c.name === category);
                if (customCat && customCat.keywords.length > 0) {
                  const categoryHeadline = headlines.find(h =>
                    customCat.keywords.some(kw => h.toLowerCase().includes(kw.toLowerCase()))
                  );
                  exampleHeadline = categoryHeadline || headlines[0];
                }
              }
              
              bestCategoryExamples[campaignType][category] = {
                headline: exampleHeadline,
                convRate: currentConvRate
              };
              
              // Debug: Log first few category examples
              if (processedRows < 3) {
                console.log(`Best ${category} example updated:`, exampleHeadline.substring(0, 50), `(Conv Rate: ${currentConvRate.toFixed(2)}%)`);
              }
            }
          }

          // Aggregate by campaign
          if (!campMap.has(campName)) {
            campMap.set(campName, { name: campName, impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 });
          }
          const c = campMap.get(campName)!;
          c.impr += impr; c.clicks += clicks; c.cost += cost; c.conv += conv; c.rev += rev; c.adCount += 1;
          
          // Track Ad Strength (if column exists)
          if (colMap.adStrength !== -1) {
            const strengthValue = cols[colMap.adStrength];
            if (strengthValue && strengthValue.trim() !== '' && strengthValue !== '--') {
              const strength = strengthValue.trim();
              if (!adStrengthMap.has(strength)) {
                adStrengthMap.set(strength, { clicks: 0, impr: 0, conv: 0, cost: 0, adCount: 0 });
              }
              const s = adStrengthMap.get(strength)!;
              s.clicks += clicks;
              s.impr += impr;
              s.conv += conv;
              s.cost += cost;
              s.adCount += 1;
            }
          }
          
          processedRows++;
        }

        // Process top assets
        const headlinePerf: AssetPerformance[] = Array.from(headlineMap.entries())
          .filter(([_, data]) => data.clicks >= 50) // Min threshold
          .map(([text, data]) => ({
            text,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            cpa: data.conv > 0 ? data.cost / data.conv : 0,
            cost: data.cost
          }))
          .sort((a, b) => b.convRate - a.convRate)
          .slice(0, 10);

        const descriptionPerf: AssetPerformance[] = Array.from(descriptionMap.entries())
          .filter(([_, data]) => data.clicks >= 50)
          .map(([text, data]) => ({
            text,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            cpa: data.conv > 0 ? data.cost / data.conv : 0,
            cost: data.cost
          }))
          .sort((a, b) => b.convRate - a.convRate)
          .slice(0, 10);

        // Process position performance
        const positionPerf: PositionPerformance[] = Array.from(positionMap.entries())
          .map(([position, data]) => ({
            position,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            adCount: data.adCount
          }))
          .sort((a, b) => a.position - b.position);

        // Process length buckets
        const lengthBuckets: LengthBucket[] = [
          { range: '0-20', minLength: 0, maxLength: 20 },
          { range: '21-30', minLength: 21, maxLength: 30 },
          { range: '31-40', minLength: 31, maxLength: 40 },
          { range: '41-50', minLength: 41, maxLength: 50 },
          { range: '51-60', minLength: 51, maxLength: 60 },
          { range: '61+', minLength: 61, maxLength: 999 }
        ].map(bucket => {
          const data = lengthMap.get(bucket.range) || { clicks: 0, impr: 0, conv: 0, adCount: 0 };
          return {
            ...bucket,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            adCount: data.adCount
          };
        }).filter(b => b.adCount > 0);

        // Process CTA performance
        const ctaPerf: CTAPerformance[] = Array.from(ctaMap.entries())
          .map(([cta, data]) => ({
            cta,
            category: data.category,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            adCount: data.adCount
          }))
          .sort((a, b) => b.convRate - a.convRate);

        // Process Numbers analysis
        const numbersPerf: NumbersAnalysis[] = Array.from(numbersMap.entries())
          .map(([hasNums, data]) => ({
            hasNumbers: hasNums,
            label: hasNums ? 'With Numbers' : 'Without Numbers',
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            adCount: data.adCount
          }))
          .filter(n => n.adCount > 0);

        // Process Questions analysis
        const questionsPerf: QuestionAnalysis[] = Array.from(questionMap.entries())
          .map(([isQ, data]) => ({
            isQuestion: isQ,
            label: isQ ? 'Questions' : 'Statements',
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            adCount: data.adCount
          }))
          .filter(q => q.adCount > 0);

        // Process USP performance
        const uspPerf: USPAnalysis[] = Array.from(uspMap.entries())
          .map(([usp, data]) => ({
            usp,
            category: data.category,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            adCount: data.adCount
          }))
          .sort((a, b) => b.convRate - a.convRate);

        // Process Ad Strength performance
        const adStrengthPerf: AdStrengthAnalysis[] = Array.from(adStrengthMap.entries())
          .map(([strength, data]) => ({
            strength,
            clicks: data.clicks,
            impr: data.impr,
            ctr: data.impr > 0 ? (data.clicks / data.impr) * 100 : 0,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            conversions: data.conv,
            cost: data.cost,
            cpa: data.conv > 0 ? data.cost / data.conv : 0,
            adCount: data.adCount
          }))
          .sort((a, b) => {
            // Sort by strength order: Excellent > Good > Average > Poor
            const order: Record<string, number> = { 'Excellent': 4, 'Good': 3, 'Average': 2, 'Poor': 1 };
            return (order[b.strength] || 0) - (order[a.strength] || 0);
          });

        // Process Asset Combinations
        const combinationsPerf: AssetCombination[] = Array.from(combinationsMap.values())
          .filter(c => c.clicks >= 50) // Min threshold for statistical significance
          .map(c => ({
            headline: c.headline,
            description: c.description,
            clicks: c.clicks,
            impr: c.impr,
            ctr: c.impr > 0 ? (c.clicks / c.impr) * 100 : 0,
            convRate: c.clicks > 0 ? (c.conv / c.clicks) * 100 : 0,
            conversions: c.conv,
            cost: c.cost,
            cpa: c.conv > 0 ? c.cost / c.conv : 0
          }))
          .sort((a, b) => b.convRate - a.convRate)
          .slice(0, 10); // Top 10

        // Process Budget Efficiency Insights
        const budgetInsightsData: BudgetInsight[] = [];
        
        // Calculate median conv rate and CPA for context
        const allAssets = [
          ...Array.from(headlineMap.entries()).map(([text, data]) => ({ 
            text, 
            type: 'headline' as const, 
            ...data,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            cpa: data.conv > 0 ? data.cost / data.conv : 0
          })),
          ...Array.from(descriptionMap.entries()).map(([text, data]) => ({ 
            text, 
            type: 'description' as const, 
            ...data,
            convRate: data.clicks > 0 ? (data.conv / data.clicks) * 100 : 0,
            cpa: data.conv > 0 ? data.cost / data.conv : 0
          }))
        ].filter(a => a.clicks >= 50); // Min threshold
        
        if (allAssets.length > 0) {
          const sortedByConvRate = [...allAssets].sort((a, b) => a.convRate - b.convRate);
          const medianConvRate = sortedByConvRate[Math.floor(sortedByConvRate.length / 2)]?.convRate || 0;
          
          const sortedByCPA = [...allAssets].filter(a => a.cpa > 0).sort((a, b) => a.cpa - b.cpa);
          const medianCPA = sortedByCPA[Math.floor(sortedByCPA.length / 2)]?.cpa || 0;
          
          // Find wasted spend: high cost, low conv rate
          const wastedSpend = allAssets
            .filter(a => a.cost > 1000 && a.convRate < medianConvRate * 0.5 && a.cpa > medianCPA * 1.5)
            .sort((a, b) => b.cost - a.cost)
            .slice(0, 5)
            .map(a => ({
              type: 'wasted' as const,
              assetText: a.text,
              assetType: a.type,
              clicks: a.clicks,
              cost: a.cost,
              conversions: a.conv,
              convRate: a.convRate,
              cpa: a.cpa,
              recommendation: `Pause or replace - ${currency} ${a.cost.toFixed(0)} spent with ${a.convRate.toFixed(1)}% conv rate`
            }));
          
          // Find scaling opportunities: low cost, high conv rate, low impressions
          const scalingOps = allAssets
            .filter(a => a.convRate > medianConvRate * 1.5 && a.cpa < medianCPA * 0.8 && a.impr < 10000)
            .sort((a, b) => b.convRate - a.convRate)
            .slice(0, 5)
            .map(a => ({
              type: 'scaling' as const,
              assetText: a.text,
              assetType: a.type,
              clicks: a.clicks,
              cost: a.cost,
              conversions: a.conv,
              convRate: a.convRate,
              cpa: a.cpa,
              recommendation: `Scale up - ${a.convRate.toFixed(1)}% conv rate with only ${a.impr.toFixed(0)} impressions`
            }));
          
          budgetInsightsData.push(...wastedSpend, ...scalingOps);
        }

        setCampaigns(Array.from(campMap.values()));
        setToneByType(toneByType);
        setCategoryByType(categoryByType);
        setBestToneExamples(bestToneExamples);
        setBestCategoryExamples(bestCategoryExamples);
        setTopHeadlines(headlinePerf);
        setTopDescriptions(descriptionPerf);
        setHeadlinePositions(positionPerf);
        setHeadlineLengths(lengthBuckets);
        setCtaPerformance(ctaPerf);
        setNumbersAnalysis(numbersPerf);
        setQuestionAnalysis(questionsPerf);
        setUspAnalysis(uspPerf);
        setAdStrengthData(adStrengthPerf);
        setTopCombinations(combinationsPerf);
        setBudgetInsights(budgetInsightsData);
        
        console.log('Analysis complete:', {
          positions: positionPerf.length,
          lengthBuckets: lengthBuckets.length,
          topHeadlines: headlinePerf.length,
          topDescriptions: descriptionPerf.length,
          ctas: ctaPerf.length,
          usps: uspPerf.length,
          roasFormat: roasFormatDetected || 'No ROAS data'
        });
        setMetadata({
          dateRange: dateRange || 'Date range not detected',
          currency: currency,
          totalRows: processedRows,
          hasConversions: colMap.conv !== -1,
          hasRevenue: colMap.roas !== -1 || colMap.convValue !== -1,
          revenueSource: colMap.roas !== -1 ? 'roas' : colMap.convValue !== -1 ? 'conv_value' : 'none',
          hasPositions: headlinePositionMap.size > 0,
          hasAdStrength: colMap.adStrength !== -1
        });
        setStatus(`Successfully analyzed ${processedRows} ads.`);
      } catch (err: any) {
        setError(err.message);
        setStatus('');
      }
    }
    reader.readAsText(file)
  }

  // === CALCULATIONS ===
  const calcMetrics = (d: AggregatedMetrics): CalculatedMetrics => ({
    ctr: d.impr > 0 ? (d.clicks / d.impr) * 100 : 0,
    cpc: d.clicks > 0 ? (d.cost / d.clicks) : 0,
    cpm: d.impr > 0 ? (d.cost / d.impr) * 1000 : 0,
    convRate: d.clicks > 0 ? (d.conv / d.clicks) * 100 : 0,
    roas: d.cost > 0 ? (d.rev / d.cost) : 0
  })

  const getCurrencySymbol = (currency: string) => {
    const symbols: Record<string, string> = {
      'CZK': 'Kč',
      'EUR': '€',
      'USD': '$',
      'GBP': '£',
      'PLN': 'zł',
      'HUF': 'Ft',
      'RON': 'lei',
      'SEK': 'kr',
      'NOK': 'kr',
      'DKK': 'kr'
    };
    return symbols[currency] || currency;
  }

  const formatVal = (val: number, type: 'pct' | 'curr' | 'num' | 'roas') => {
    if (type === 'roas') return val.toFixed(2) + 'x';
    if (type === 'pct') return val.toFixed(2) + '%';
    if (type === 'curr') return getCurrencySymbol(metadata?.currency || 'CZK') + ' ' + val.toFixed(2);
    return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 font-sans">
      <div className="max-w-7xl mx-auto">
        
        {/* HEADER */}
        <div className="mb-10">
          <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-blue-400 to-indigo-400 mb-3">
            Advanced Ad Copy Analyzer
          </h1>
          <p className="text-slate-400 text-lg">Upload your ad-level export. I will classify copy by <strong className="text-blue-400">Tone</strong>, <strong className="text-purple-400">Custom Categories</strong>, and identify <strong className="text-emerald-400">top-performing assets</strong>.</p>
        </div>

        {/* CUSTOM CATEGORIES INPUT */}
        <div className="bg-gradient-to-r from-purple-950/30 to-blue-950/30 border border-purple-800/50 p-6 rounded-2xl mb-6">
          <div className="flex items-start gap-4">
            <div className="text-3xl">🏷️</div>
            <div className="flex-1">
              <h3 className="text-lg font-bold text-white mb-2">Custom Analysis Categories (Optional)</h3>
              <p className="text-sm text-slate-400 mb-4">
                Define up to 3 custom categories to analyze your copy. Leave empty to use default "Uncategorized" mode.
                {detectedBrands.length > 0 && (
                  <span className="block mt-2 text-blue-300">
                    💡 Auto-detected from URLs: <strong>{detectedBrands.join(', ')}</strong>
                  </span>
                )}
              </p>
              
              {/* Category Inputs */}
              <div className="space-y-3 mb-4">
                {customCategories.map((category, idx) => {
                  const colors = ['purple', 'blue', 'pink'];
                  const colorClass = colors[idx];
                  
                  return (
                    <div key={category.id} className="grid grid-cols-3 gap-3">
                      <input
                        type="text"
                        placeholder={`Category ${idx + 1} name`}
                        value={category.name}
                        onChange={(e) => {
                          const updated = [...customCategories];
                          updated[idx] = { ...updated[idx], name: e.target.value };
                          setCustomCategories(updated);
                        }}
                        className={`px-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-${colorClass}-500 focus:outline-none`}
                      />
                      <input
                        type="text"
                        placeholder="Keywords (comma-separated)"
                        value={category.keywords.join(', ')}
                        onChange={(e) => {
                          const keywords = e.target.value
                            .split(',')
                            .map(k => k.trim())
                            .filter(k => k.length > 0);
                          const updated = [...customCategories];
                          updated[idx] = { ...updated[idx], keywords };
                          setCustomCategories(updated);
                        }}
                        className={`col-span-2 px-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-${colorClass}-500 focus:outline-none`}
                      />
                    </div>
                  );
                })}
              </div>
              
              {/* Detection Mode Radio Buttons */}
              {customCategories.some(c => c.name && c.keywords.length > 0) && (
                <div className="mb-4 p-3 bg-slate-900/50 rounded-lg border border-slate-700">
                  <p className="text-xs font-bold text-slate-400 mb-2">DETECTION MODE:</p>
                  <div className="space-y-2">
                    <label className="flex items-start gap-3 cursor-pointer group">
                      <input
                        type="radio"
                        name="categoryMode"
                        value="manual"
                        checked={categoryDetectionMode === 'manual'}
                        onChange={() => setCategoryDetectionMode('manual')}
                        className="mt-0.5 text-purple-600 focus:ring-purple-500"
                      />
                      <div className="flex-1">
                        <div className="text-sm font-medium text-white group-hover:text-purple-300 transition-colors">
                          Only from fields above
                        </div>
                        <div className="text-xs text-slate-500">
                          Use only defined categories
                        </div>
                      </div>
                    </label>
                    <label className="flex items-start gap-3 cursor-pointer group">
                      <input
                        type="radio"
                        name="categoryMode"
                        value="combined"
                        checked={categoryDetectionMode === 'combined'}
                        onChange={() => setCategoryDetectionMode('combined')}
                        className="mt-0.5 text-purple-600 focus:ring-purple-500"
                      />
                      <div className="flex-1">
                        <div className="text-sm font-medium text-white group-hover:text-purple-300 transition-colors">
                          Combined (categories + domain)
                        </div>
                        <div className="text-xs text-slate-500">
                          {detectedBrands.length > 0 ? (
                            <>Merge first category with detected brands: <span className="text-blue-400">{detectedBrands.join(', ')}</span></>
                          ) : (
                            <>Will combine first category with auto-detected brands from URLs after upload</>
                          )}
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              )}
              
              {/* Active Categories Display */}
              {customCategories.filter(c => c.name && c.keywords.length > 0).length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="text-xs font-bold text-green-400">✓ Active Categories:</p>
                  {customCategories.map((cat, idx) => {
                    if (!cat.name || cat.keywords.length === 0) return null;
                    const colors = ['purple', 'blue', 'pink'];
                    const colorClass = colors[idx];
                    
                    return (
                      <div key={cat.id} className="flex items-center gap-2 text-xs">
                        <span className={`px-2 py-1 bg-${colorClass}-900/50 text-${colorClass}-300 rounded font-medium`}>
                          {cat.name}
                        </span>
                        <span className="text-slate-500">→</span>
                        <span className="text-slate-400">{cat.keywords.join(', ')}</span>
                        {categoryDetectionMode === 'combined' && idx === 0 && detectedBrands.length > 0 && (
                          <>
                            <span className="text-slate-500">+</span>
                            <span className="text-blue-400">{detectedBrands.join(', ')}</span>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* UPLOAD SECTION */}
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl mb-8 shadow-xl">
          <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-slate-700 border-dashed rounded-xl cursor-pointer hover:bg-slate-800 transition-colors group">
            <div className="flex flex-col items-center justify-center">
              <svg className="w-10 h-10 mb-2 text-slate-600 group-hover:text-emerald-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <p className="text-sm text-slate-400"><span className="font-bold text-emerald-400">Click to upload</span> Ad Report CSV</p>
            </div>
            <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />
          </label>
          {status && !error && (
            <div className="mt-4 text-emerald-400 text-sm font-bold text-center flex items-center justify-center gap-2">
              <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              {status}
            </div>
          )}
          {error && (
            <div className="mt-4 p-4 bg-red-950/50 border border-red-800 text-red-400 rounded-lg text-sm font-bold text-center">
              🚨 {error}
            </div>
          )}
        </div>

        {/* RESULTS */}
        {Object.keys(toneByType).length > 0 && metadata && (
          <div className="animate-in fade-in duration-500 space-y-8">
            
            {/* METADATA BAR */}
            <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-6">
                <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Report Period</p>
                  <p className="text-sm text-white font-bold">{metadata.dateRange}</p>
                </div>
                <div className="h-8 w-px bg-slate-700"></div>
                <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Currency</p>
                  <p className="text-sm text-white font-bold">{metadata.currency}</p>
                </div>
                <div className="h-8 w-px bg-slate-700"></div>
                <div>
                  <p className="text-xs text-slate-500 uppercase font-bold">Ads Analyzed</p>
                  <p className="text-sm text-white font-bold">{metadata.totalRows.toLocaleString()}</p>
                </div>
              </div>
            </div>

            {/* DATA AVAILABILITY INFO */}
            <div className="bg-slate-800/30 border border-slate-700/50 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <div className="text-2xl">ℹ️</div>
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-white mb-2">Data Availability</h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <span className={metadata.hasConversions ? 'text-green-400' : 'text-red-400'}>
                        {metadata.hasConversions ? '✓' : '✗'}
                      </span>
                      <span className="text-slate-300">Conversions</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={metadata.hasRevenue ? 'text-green-400' : 'text-red-400'}>
                        {metadata.hasRevenue ? '✓' : '✗'}
                      </span>
                      <span className="text-slate-300">
                        Revenue {metadata.hasRevenue && (
                          <span className="text-slate-500">
                            ({metadata.revenueSource === 'roas' ? 'ROAS' : 'Conv. Value'})
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={metadata.hasPositions ? 'text-green-400' : 'text-orange-400'}>
                        {metadata.hasPositions ? '✓' : '○'}
                      </span>
                      <span className="text-slate-300">Position Data</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={metadata.hasAdStrength ? 'text-green-400' : 'text-orange-400'}>
                        {metadata.hasAdStrength ? '✓' : '○'}
                      </span>
                      <span className="text-slate-300">Ad Strength</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-blue-400">ℹ️</span>
                      <span className="text-slate-300">
                        {metadata.hasRevenue 
                          ? 'ROAS calculated' 
                          : 'ROAS unavailable'}
                      </span>
                    </div>
                  </div>
                  {!metadata.hasRevenue && (
                    <div className="mt-3 p-2 bg-yellow-900/20 border border-yellow-800/30 rounded text-xs text-yellow-300">
                      <strong>⚠️ Missing Revenue Data:</strong> Add "Conv. value" or "ROAS" column to your export for complete analysis.
                    </div>
                  )}
                  {!metadata.hasPositions && (
                    <div className="mt-2 p-2 bg-orange-900/20 border border-orange-800/30 rounded text-xs text-orange-300">
                      <strong>○ Position Analysis Unavailable:</strong> Include headline position columns for position performance insights.
                    </div>
                  )}
                  {(() => {
                    const activeCategories = customCategories.filter(c => c.name && c.keywords.length > 0);
                    const hasCategories = activeCategories.length > 0;
                    
                    if (!hasCategories && detectedBrands.length === 0) {
                      return (
                        <div className="mt-2 p-2 bg-yellow-900/20 border border-yellow-800/30 rounded text-xs text-yellow-300">
                          <strong>ℹ️ No Custom Categories:</strong> Analysis will show "Uncategorized" only. Define categories above for deeper insights.
                        </div>
                      );
                    }
                    
                    if (!hasCategories && detectedBrands.length > 0) {
                      return (
                        <div className="mt-2 p-2 bg-green-900/20 border border-green-800/30 rounded text-xs text-green-300">
                          <strong>✓ Auto Brand Detection Active:</strong> Using "{detectedBrands.join(', ')}" for Brand/Non-Brand analysis. Define custom categories above for more granular insights.
                        </div>
                      );
                    }
                    
                    if (hasCategories) {
                      return (
                        <div className="mt-2 p-2 bg-green-900/20 border border-green-800/30 rounded text-xs text-green-300">
                          <strong>✓ {activeCategories.length} Categories Active:</strong> {activeCategories.map(c => c.name).join(', ')}
                          {categoryDetectionMode === 'combined' && detectedBrands.length > 0 && (
                            <span> + {detectedBrands.join(', ')} (combined)</span>
                          )}
                        </div>
                      );
                    }
                    
                    return null;
                  })()}
                </div>
              </div>
            </div>

            {/* TONE ANALYSIS BY CAMPAIGN TYPE */}
            {['CW', 'ST', 'GN'].map(campaignType => {
              const toneData = toneByType[campaignType];
              if (!toneData) return null;
              
              // Check if this campaign type has any data
              const totalAds = Object.values(toneData).reduce((sum, d) => sum + d.adCount, 0);
              if (totalAds === 0) return null;

              const typeLabels: Record<string, string> = {
                CW: 'Brand campaigns',
                ST: 'Strategic campaigns',
                GN: 'Generic campaigns'
              };

              const typeColors: Record<string, string> = {
                CW: 'from-amber-500 to-orange-500',
                ST: 'from-cyan-500 to-blue-500',
                GN: 'from-violet-500 to-purple-500'
              };

              return (
                <div key={`tone-${campaignType}`}>
                  <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                    <span className={`w-1 h-8 bg-gradient-to-b ${typeColors[campaignType]} rounded-full`}></span>
                    Tone Analysis: {typeLabels[campaignType]}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {['Factual', 'Emotional'].map(tone => {
                      const data = toneData[tone];
                      if (data.adCount === 0) return null;
                      
                      const m = calcMetrics(data);
                      const isFact = tone === 'Factual';
                      
                      const otherTone = isFact ? 'Emotional' : 'Factual';
                      const otherData = toneData[otherTone];
                      const mOther = calcMetrics(otherData);

                      return (
                        <div key={tone} className={`relative p-6 rounded-2xl border-2 ${isFact ? 'bg-blue-950/20 border-blue-900/50' : 'bg-rose-950/20 border-rose-900/50'}`}>
                          <div className="flex justify-between items-center mb-6 border-b border-slate-800 pb-4">
                            <div>
                              <h3 className={`text-2xl font-black ${isFact ? 'text-blue-400' : 'text-rose-400'}`}>
                                {tone} Tone
                              </h3>
                              <p className="text-xs text-slate-500 mt-1">Based on {data.adCount} ads</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-slate-500">Total Spend</p>
                              <p className="text-lg font-bold text-white">{formatVal(data.cost, 'curr')}</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-6">
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">CTR</p>
                              <p className="text-2xl font-black text-white flex items-center gap-2">
                                {formatVal(m.ctr, 'pct')}
                                {otherData.adCount > 0 && m.ctr > mOther.ctr && <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full">Winner</span>}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">ROAS</p>
                              <p className="text-2xl font-black text-white flex items-center gap-2">
                                {formatVal(m.roas, 'roas')}
                                {otherData.adCount > 0 && m.roas > mOther.roas && <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full">Winner</span>}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">Conv. Rate</p>
                              <p className="text-xl font-bold text-slate-300">{formatVal(m.convRate, 'pct')}</p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">CPC</p>
                              <p className="text-xl font-bold text-slate-300 flex items-center gap-2">
                                {formatVal(m.cpc, 'curr')}
                                {otherData.adCount > 0 && m.cpc < mOther.cpc && <span className="text-[10px] px-1.5 py-0.5 bg-emerald-900/50 text-emerald-400 rounded">Cheaper</span>}
                              </p>
                            </div>
                          </div>
                          
                          {/* Best Example */}
                          {bestToneExamples[campaignType]?.[tone]?.headline && (
                            <div className="mt-4 pt-4 border-t border-slate-700/50">
                              <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Example:</p>
                              <p className="text-sm italic text-slate-300 line-clamp-2">
                                "{bestToneExamples[campaignType][tone].headline}"
                              </p>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              );
            })}

            {/* CUSTOM CATEGORIES ANALYSIS BY CAMPAIGN TYPE */}
            {['CW', 'ST', 'GN'].map(campaignType => {
              const categoryData = categoryByType[campaignType];
              if (!categoryData) return null;
              
              // Check if this campaign type has any data
              const totalAds = Object.values(categoryData).reduce((sum, d) => sum + d.adCount, 0);
              if (totalAds === 0) return null;

              const typeLabels: Record<string, string> = {
                CW: 'Brand campaigns',
                ST: 'Strategic campaigns',
                GN: 'Generic campaigns'
              };

              const typeColors: Record<string, string> = {
                CW: 'from-amber-500 to-orange-500',
                ST: 'from-cyan-500 to-blue-500',
                GN: 'from-violet-500 to-purple-500'
              };
              
              // Get categories with data
              const categoriesWithData = Object.entries(categoryData)
                .filter(([_, data]) => data.adCount > 0)
                .map(([name, data]) => ({ name, data }));
              
              if (categoriesWithData.length === 0) return null;

              // Determine if using auto-detected brands or custom categories
              const isAutoBrand = categoriesWithData.every(c => c.name === 'Brand' || c.name === 'Non-Brand');
              const sectionTitle = isAutoBrand ? 'Brand Presence' : 'Custom Categories';
              
              return (
                <div key={`category-${campaignType}`}>
                  <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                    <span className={`w-1 h-8 bg-gradient-to-b ${typeColors[campaignType]} rounded-full`}></span>
                    {sectionTitle}: {typeLabels[campaignType]}
                  </h2>
                  <div className={`grid grid-cols-1 ${categoriesWithData.length > 2 ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-6`}>
                    
                    {categoriesWithData.map(({ name, data }, idx) => {
                      const m = calcMetrics(data);
                      
                      // Determine color based on category
                      const isUncategorized = name === 'Uncategorized';
                      const categoryColors = ['purple', 'blue', 'pink'];
                      const categoryIdx = customCategories.findIndex(c => c.name === name);
                      const colorTheme = isUncategorized ? 'slate' : categoryColors[categoryIdx] || 'slate';
                      
                      // Find best category for winner badge
                      const bestConvRate = Math.max(...categoriesWithData.map(c => calcMetrics(c.data).convRate));
                      const isWinner = m.convRate === bestConvRate && m.convRate > 0;

                      return (
                        <div key={name} className={`relative p-6 rounded-2xl border-2 ${
                          isUncategorized 
                            ? 'bg-slate-900/20 border-slate-800' 
                            : `bg-${colorTheme}-950/20 border-${colorTheme}-900/50`
                        }`}>
                          <div className="flex justify-between items-center mb-6 border-b border-slate-800 pb-4">
                            <div>
                              <h3 className={`text-2xl font-black ${
                                isUncategorized ? 'text-slate-400' : `text-${colorTheme}-400`
                              }`}>
                                {name}
                              </h3>
                              <p className="text-xs text-slate-500 mt-1">Based on {data.adCount} ads</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-slate-500">Total Spend</p>
                              <p className="text-lg font-bold text-white">{formatVal(data.cost, 'curr')}</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-6">
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">CTR</p>
                              <p className="text-2xl font-black text-white flex items-center gap-2">
                                {formatVal(m.ctr, 'pct')}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">Conv. Rate</p>
                              <p className="text-2xl font-black text-white flex items-center gap-2">
                                {formatVal(m.convRate, 'pct')}
                                {isWinner && <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full">Winner</span>}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">CPC</p>
                              <p className="text-xl font-bold text-slate-300">{formatVal(m.cpc, 'curr')}</p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">ROAS</p>
                              <p className="text-xl font-bold text-slate-300">{formatVal(m.roas, 'roas')}</p>
                            </div>
                          </div>
                          
                          {/* Best Example */}
                          {bestCategoryExamples[campaignType]?.[name]?.headline && (
                            <div className="mt-4 pt-4 border-t border-slate-700/50">
                              <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Example:</p>
                              <p className="text-sm italic text-slate-300 line-clamp-2">
                                "{bestCategoryExamples[campaignType][name].headline}"
                              </p>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              );
            })}

            {/* TOP PERFORMING ASSETS */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              
              {/* TOP HEADLINES */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800 bg-gradient-to-r from-emerald-950/30 to-slate-900">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">🏆</span> Top Headlines by Conv. Rate
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Best-performing headlines (min. 50 clicks)</p>
                </div>
                <div className="p-6 space-y-4 max-h-[600px] overflow-y-auto">
                  {topHeadlines.map((headline, idx) => (
                    <div key={idx} className="p-4 bg-slate-800/50 rounded-xl border border-slate-700 hover:border-emerald-900/50 transition-colors">
                      <div className="flex items-start justify-between mb-2">
                        <p className="text-sm font-medium text-white flex-1 pr-4">{headline.text}</p>
                        <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full font-bold shrink-0">
                          #{idx + 1}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 mt-3 text-xs">
                        <div>
                          <p className="text-slate-500">Conv. Rate</p>
                          <p className="font-bold text-emerald-400">{headline.convRate.toFixed(2)}%</p>
                        </div>
                        <div>
                          <p className="text-slate-500">CTR</p>
                          <p className="font-bold text-white">{headline.ctr.toFixed(2)}%</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Conversions</p>
                          <p className="font-bold text-white">{headline.conversions.toFixed(0)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                  {topHeadlines.length === 0 && (
                    <p className="text-slate-500 text-center py-8">No headlines meet the minimum threshold (50 clicks)</p>
                  )}
                </div>
              </div>

              {/* TOP DESCRIPTIONS */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800 bg-gradient-to-r from-blue-950/30 to-slate-900">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">📝</span> Top Descriptions by Conv. Rate
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Best-performing descriptions (min. 50 clicks)</p>
                </div>
                <div className="p-6 space-y-4 max-h-[600px] overflow-y-auto">
                  {topDescriptions.map((desc, idx) => (
                    <div key={idx} className="p-4 bg-slate-800/50 rounded-xl border border-slate-700 hover:border-blue-900/50 transition-colors">
                      <div className="flex items-start justify-between mb-2">
                        <p className="text-sm font-medium text-white flex-1 pr-4">{desc.text}</p>
                        <span className="text-xs px-2 py-1 bg-blue-900/50 text-blue-400 rounded-full font-bold shrink-0">
                          #{idx + 1}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 mt-3 text-xs">
                        <div>
                          <p className="text-slate-500">Conv. Rate</p>
                          <p className="font-bold text-blue-400">{desc.convRate.toFixed(2)}%</p>
                        </div>
                        <div>
                          <p className="text-slate-500">CTR</p>
                          <p className="font-bold text-white">{desc.ctr.toFixed(2)}%</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Conversions</p>
                          <p className="font-bold text-white">{desc.conversions.toFixed(0)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                  {topDescriptions.length === 0 && (
                    <p className="text-slate-500 text-center py-8">No descriptions meet the minimum threshold (50 clicks)</p>
                  )}
                </div>
              </div>
            </div>

            {/* HEADLINE POSITION ANALYSIS */}
            {headlinePositions.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">📍</span> Headline Position Performance
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Which headline positions drive best results</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-5 gap-3">
                    {headlinePositions.slice(0, 15).map((pos) => {
                      const maxConvRate = Math.max(...headlinePositions.map(p => p.convRate), 0.01);
                      const convIntensity = maxConvRate > 0 ? pos.convRate / maxConvRate : 0;
                      
                      // Use distinct colors for each tier - much more visible
                      let cardClass = '';
                      let badgeLabel = '';
                      let badgeColor = '';
                      
                      if (convIntensity >= 0.95) {
                        cardClass = 'bg-green-900/40 border-green-500 border-4';
                        badgeLabel = '🔥 Best';
                        badgeColor = 'bg-green-500/30 text-green-200';
                      } else if (convIntensity >= 0.85) {
                        cardClass = 'bg-emerald-900/30 border-emerald-500 border-3';
                        badgeLabel = '⭐ Great';
                        badgeColor = 'bg-emerald-500/30 text-emerald-200';
                      } else if (convIntensity >= 0.70) {
                        cardClass = 'bg-teal-900/25 border-teal-600 border-2';
                        badgeLabel = '👍 Good';
                        badgeColor = 'bg-teal-500/30 text-teal-200';
                      } else if (convIntensity >= 0.50) {
                        cardClass = 'bg-cyan-900/20 border-cyan-700/60 border-2';
                        badgeLabel = '';
                        badgeColor = '';
                      } else if (convIntensity >= 0.30) {
                        cardClass = 'bg-slate-800/40 border-slate-600/60 border-2';
                        badgeLabel = '';
                        badgeColor = '';
                      } else {
                        cardClass = 'bg-slate-900/60 border-slate-700/40 border-2';
                        badgeLabel = '⚠️ Low';
                        badgeColor = 'bg-slate-600/30 text-slate-300';
                      }
                      
                      return (
                        <div 
                          key={pos.position} 
                          className={`relative p-4 rounded-xl transition-all hover:scale-105 cursor-pointer ${cardClass}`}
                        >
                          <div className="text-center">
                            <div className="text-xs text-slate-500 font-bold mb-1">Position</div>
                            <div className="text-3xl font-black text-white mb-3">{pos.position}</div>
                            {badgeLabel && (
                              <div className="mb-2">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${badgeColor}`}>
                                  {badgeLabel}
                                </span>
                              </div>
                            )}
                            <div className="space-y-2 text-xs">
                              <div>
                                <div className="text-slate-400">CTR</div>
                                <div className="font-bold text-emerald-400">{pos.ctr.toFixed(2)}%</div>
                              </div>
                              <div>
                                <div className="text-slate-400">Conv Rate</div>
                                <div className="font-bold text-white">{pos.convRate.toFixed(2)}%</div>
                              </div>
                              <div className="pt-2 border-t border-slate-700">
                                <div className="text-slate-500">{pos.adCount} ads</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  
                  {/* Color Legend */}
                  <div className="mt-4 flex items-center justify-center gap-4 text-xs flex-wrap">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded bg-green-900/40 border-4 border-green-500"></div>
                      <span className="text-slate-300 font-medium">🔥 Best (95%+)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded bg-emerald-900/30 border-3 border-emerald-500"></div>
                      <span className="text-slate-300 font-medium">⭐ Great (85-94%)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded bg-teal-900/25 border-2 border-teal-600"></div>
                      <span className="text-slate-300 font-medium">👍 Good (70-84%)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded bg-cyan-900/20 border-2 border-cyan-700/60"></div>
                      <span className="text-slate-400">Average (50-69%)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded bg-slate-900/60 border-2 border-slate-700/40"></div>
                      <span className="text-slate-400">⚠️ Low (&lt;30%)</span>
                    </div>
                  </div>
                  
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Pin your best-performing headlines to positions with highest conversion rates. 
                      Positions 1-3 typically get the most visibility.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* HEADLINE LENGTH ANALYSIS */}
            {headlineLengths.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">📏</span> Headline Length vs Performance
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Optimal character count for your headlines</p>
                </div>
                <div className="p-6">
                  <div className="space-y-4">
                    {headlineLengths.map((bucket, idx) => {
                      const maxCTR = Math.max(...headlineLengths.map(b => b.ctr), 0.01);
                      const maxConvRate = Math.max(...headlineLengths.map(b => b.convRate), 0.01);
                      const isBest = maxConvRate > 0 && bucket.convRate === maxConvRate;
                      
                      return (
                        <div 
                          key={bucket.range} 
                          className={`p-5 rounded-xl border-2 transition-all ${
                            isBest 
                              ? 'bg-emerald-950/30 border-emerald-900/50' 
                              : 'bg-slate-800/30 border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-4">
                              <div className="text-center min-w-[100px]">
                                <div className="text-xs text-slate-500 mb-1">Characters</div>
                                <div className="text-2xl font-black text-white">{bucket.range}</div>
                                <div className="text-xs text-slate-500 mt-1">{bucket.adCount} headlines</div>
                              </div>
                              
                              <div className="h-12 w-px bg-slate-700"></div>
                              
                              <div className="grid grid-cols-3 gap-6">
                                <div>
                                  <div className="text-xs text-slate-400 mb-1">CTR</div>
                                  <div className="text-lg font-bold text-white">{bucket.ctr.toFixed(2)}%</div>
                                  <div 
                                    className="mt-1 h-1 rounded-full bg-blue-500/30"
                                    style={{ width: `${maxCTR > 0 ? Math.min((bucket.ctr / maxCTR) * 100, 100) : 0}%` }}
                                  ></div>
                                </div>
                                <div>
                                  <div className="text-xs text-slate-400 mb-1">Conv Rate</div>
                                  <div className="text-lg font-bold text-emerald-400">{bucket.convRate.toFixed(2)}%</div>
                                  <div 
                                    className="mt-1 h-1 rounded-full bg-emerald-500/30"
                                    style={{ width: `${maxConvRate > 0 ? Math.min((bucket.convRate / maxConvRate) * 100, 100) : 0}%` }}
                                  ></div>
                                </div>
                                <div>
                                  <div className="text-xs text-slate-400 mb-1">Conversions</div>
                                  <div className="text-lg font-bold text-white">{bucket.conversions.toFixed(0)}</div>
                                </div>
                              </div>
                            </div>
                            
                            {isBest && (
                              <div className="ml-4">
                                <span className="px-3 py-1 bg-emerald-900/50 text-emerald-400 rounded-full text-xs font-bold">
                                  🎯 Best Performer
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Google allows up to 30 characters per headline. 
                      Find your sweet spot - too short may lack detail, too long may get truncated.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* USP ANALYSIS */}
            {uspAnalysis.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">⭐</span> Unique Selling Propositions
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Which value propositions drive conversions</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    {['Delivery', 'Quality', 'Price'].map(category => {
                      const categoryUSPs = uspAnalysis.filter(u => u.category === category);
                      if (categoryUSPs.length === 0) return null;
                      
                      return (
                        <div key={category} className="space-y-3">
                          <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wide">{category} USPs</h3>
                          {categoryUSPs.map(usp => (
                            <div key={usp.usp} className="p-4 bg-slate-800/50 rounded-xl border border-slate-700 hover:border-yellow-900/50 transition-colors">
                              <div className="flex items-center justify-between mb-2">
                                <span className="font-semibold text-white">{usp.usp}</span>
                                <span className="text-xs text-slate-500">{usp.adCount} ads</span>
                              </div>
                              <div className="grid grid-cols-2 gap-3 text-xs">
                                <div>
                                  <div className="text-slate-400">Conv Rate</div>
                                  <div className="font-bold text-yellow-400">{usp.convRate.toFixed(2)}%</div>
                                </div>
                                <div>
                                  <div className="text-slate-400">CTR</div>
                                  <div className="font-bold text-blue-400">{usp.ctr.toFixed(2)}%</div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                  <div className="p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Test different USP categories - delivery speed often wins for urgency, quality for premium products, and price for competitive markets.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* CTA ANALYSIS */}
            {ctaPerformance.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">🎯</span> Call-to-Action Performance
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Which CTAs drive the best results</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {ctaPerformance.slice(0, 9).map((cta, idx) => {
                      const maxConvRate = Math.max(...ctaPerformance.map(c => c.convRate), 0.01);
                      const isBest = idx === 0;
                      
                      return (
                        <div 
                          key={cta.cta} 
                          className={`p-4 rounded-xl border-2 ${
                            isBest ? 'bg-blue-950/30 border-blue-500/60' : 'bg-slate-800/30 border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div>
                              <div className="text-sm font-bold text-blue-400">{cta.cta}</div>
                              <div className="text-xs text-slate-500">{cta.category}</div>
                            </div>
                            {isBest && (
                              <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-[10px] font-bold">
                                🏆 Best
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <div className="text-slate-400">CTR</div>
                              <div className="font-bold text-white">{cta.ctr.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-slate-400">Conv Rate</div>
                              <div className="font-bold text-blue-400">{cta.convRate.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-slate-400">Ads</div>
                              <div className="font-bold text-white">{cta.adCount}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Action CTAs (Buy, Order) typically convert better than discovery CTAs (Learn, View) for bottom-funnel campaigns.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* NUMBERS ANALYSIS */}
            {numbersAnalysis.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">🔢</span> Numbers in Headlines
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Impact of using numbers, prices, or percentages</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-2 gap-6">
                    {numbersAnalysis.map((item) => {
                      const maxConvRate = Math.max(...numbersAnalysis.map(n => n.convRate));
                      const isBest = item.convRate === maxConvRate;
                      
                      return (
                        <div 
                          key={item.label} 
                          className={`p-6 rounded-xl border-2 ${
                            isBest ? 'bg-purple-950/30 border-purple-500/60' : 'bg-slate-800/30 border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold text-white">{item.label}</h3>
                            {isBest && (
                              <span className="px-2 py-1 bg-purple-500/20 text-purple-300 rounded text-xs font-bold">
                                👑 Winner
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-slate-400 mb-1">CTR</div>
                              <div className="text-2xl font-bold text-white">{item.ctr.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400 mb-1">Conv Rate</div>
                              <div className="text-2xl font-bold text-purple-400">{item.convRate.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400 mb-1">Conversions</div>
                              <div className="text-lg font-bold text-white">{item.conversions.toFixed(0)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400 mb-1">Headlines</div>
                              <div className="text-lg font-bold text-white">{item.adCount}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Numbers add specificity and credibility. Use them for offers (20% off), social proof (10,000+ customers), or deadlines (48 hours).
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* QUESTIONS VS STATEMENTS */}
            {questionAnalysis.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">❓</span> Questions vs Statements
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Which messaging style performs better</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-2 gap-6">
                    {questionAnalysis.map((item) => {
                      const maxConvRate = Math.max(...questionAnalysis.map(q => q.convRate));
                      const isBest = item.convRate === maxConvRate;
                      
                      return (
                        <div 
                          key={item.label} 
                          className={`p-6 rounded-xl border-2 ${
                            isBest ? 'bg-orange-950/30 border-orange-500/60' : 'bg-slate-800/30 border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold text-white">{item.label}</h3>
                            {isBest && (
                              <span className="px-2 py-1 bg-orange-500/20 text-orange-300 rounded text-xs font-bold">
                                ⭐ Better
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <div className="text-xs text-slate-400 mb-1">CTR</div>
                              <div className="text-2xl font-bold text-white">{item.ctr.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400 mb-1">Conv Rate</div>
                              <div className="text-2xl font-bold text-orange-400">{item.convRate.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400 mb-1">Conversions</div>
                              <div className="text-lg font-bold text-white">{item.conversions.toFixed(0)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400 mb-1">Headlines</div>
                              <div className="text-lg font-bold text-white">{item.adCount}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Questions engage curiosity ("Looking for...?"), statements assert benefits ("Get..."). Test both for your audience.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* USP ANALYSIS */}
            {uspAnalysis.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">💎</span> Unique Selling Propositions
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Which USPs resonate with your audience</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {uspAnalysis.slice(0, 9).map((usp, idx) => {
                      const maxConvRate = Math.max(...uspAnalysis.map(u => u.convRate), 0.01);
                      const isBest = idx === 0;
                      
                      return (
                        <div 
                          key={usp.usp} 
                          className={`p-4 rounded-xl border-2 ${
                            isBest ? 'bg-pink-950/30 border-pink-500/60' : 'bg-slate-800/30 border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div>
                              <div className="text-sm font-bold text-pink-400">{usp.usp}</div>
                              <div className="text-xs text-slate-500">{usp.category}</div>
                            </div>
                            {isBest && (
                              <span className="px-2 py-0.5 bg-pink-500/20 text-pink-300 rounded text-[10px] font-bold">
                                💎 Top
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <div className="text-slate-400">CTR</div>
                              <div className="font-bold text-white">{usp.ctr.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-slate-400">Conv Rate</div>
                              <div className="font-bold text-pink-400">{usp.convRate.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-slate-400">Ads</div>
                              <div className="font-bold text-white">{usp.adCount}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Delivery USPs (free shipping, fast delivery) often outperform generic quality claims. Test specific benefits.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ASSET COMBINATIONS */}
            {topCombinations.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">🔗</span> Best Asset Combinations
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Top-performing headline + description pairs</p>
                </div>
                <div className="p-6">
                  <div className="space-y-4">
                    {topCombinations.map((combo, idx) => {
                      const isBest = idx === 0;
                      
                      return (
                        <div 
                          key={idx} 
                          className={`p-5 rounded-xl border-2 ${
                            isBest ? 'bg-cyan-950/30 border-cyan-500/60' : 'bg-slate-800/30 border-slate-700'
                          }`}
                        >
                          <div className="flex items-start justify-between mb-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  isBest ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-700/50 text-slate-400'
                                }`}>
                                  {isBest ? '🏆 #1' : `#${idx + 1}`}
                                </span>
                              </div>
                              <div className="space-y-2">
                                <div>
                                  <div className="text-xs text-slate-500 mb-1">Headline:</div>
                                  <div className="text-sm font-medium text-white">{combo.headline}</div>
                                </div>
                                <div>
                                  <div className="text-xs text-slate-500 mb-1">Description:</div>
                                  <div className="text-sm text-slate-300">{combo.description}</div>
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-5 gap-3 mt-4 pt-4 border-t border-slate-700">
                            <div>
                              <div className="text-xs text-slate-400">Conv Rate</div>
                              <div className="text-lg font-bold text-cyan-400">{combo.convRate.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400">CTR</div>
                              <div className="text-lg font-bold text-white">{combo.ctr.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400">Conversions</div>
                              <div className="text-lg font-bold text-white">{combo.conversions.toFixed(0)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400">CPA</div>
                              <div className="text-lg font-bold text-white">{metadata?.currency || 'CZK'} {combo.cpa.toFixed(0)}</div>
                            </div>
                            <div>
                              <div className="text-xs text-slate-400">Clicks</div>
                              <div className="text-lg font-bold text-white">{combo.clicks.toFixed(0)}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> These combinations work well together. Test them in new ad groups or use them as templates for variations.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* AD STRENGTH VALIDATION */}
            {adStrengthData.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">⚡</span> Ad Strength Reality Check
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Google's Ad Strength vs actual performance</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {adStrengthData.map((item) => {
                      const colorMap: Record<string, { bg: string, border: string, text: string }> = {
                        'Excellent': { bg: 'bg-green-950/30', border: 'border-green-500/60', text: 'text-green-400' },
                        'Good': { bg: 'bg-blue-950/30', border: 'border-blue-500/60', text: 'text-blue-400' },
                        'Average': { bg: 'bg-yellow-950/30', border: 'border-yellow-500/60', text: 'text-yellow-400' },
                        'Poor': { bg: 'bg-red-950/30', border: 'border-red-500/60', text: 'text-red-400' }
                      };
                      const colors = colorMap[item.strength] || colorMap['Average'];
                      
                      return (
                        <div 
                          key={item.strength} 
                          className={`p-5 rounded-xl border-2 ${colors.bg} ${colors.border}`}
                        >
                          <div className="mb-4">
                            <h3 className={`text-lg font-bold ${colors.text}`}>{item.strength}</h3>
                            <p className="text-xs text-slate-500 mt-1">{item.adCount} ads</p>
                          </div>
                          <div className="space-y-3 text-sm">
                            <div>
                              <div className="text-slate-400 text-xs">Conv Rate</div>
                              <div className="font-bold text-white text-xl">{item.convRate.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-slate-400 text-xs">CTR</div>
                              <div className="font-bold text-white">{item.ctr.toFixed(2)}%</div>
                            </div>
                            <div>
                              <div className="text-slate-400 text-xs">CPA</div>
                              <div className="font-bold text-white">{metadata?.currency || 'CZK'} {item.cpa.toFixed(0)}</div>
                            </div>
                            <div className="pt-2 border-t border-slate-700">
                              <div className="text-slate-500 text-xs">{item.conversions.toFixed(0)} conversions</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Reality Check:</strong> Google's Ad Strength doesn't always predict performance. Focus on actual conv rate and CPA, not the label.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* BUDGET EFFICIENCY */}
            {budgetInsights.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-6 border-b border-slate-800">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <span className="text-2xl">💰</span> Budget Optimization Opportunities
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">Wasted spend to cut and scaling opportunities</p>
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    
                    {/* Wasted Spend */}
                    <div>
                      <h3 className="text-lg font-bold text-red-400 mb-4 flex items-center gap-2">
                        <span>⚠️</span> Wasted Spend
                      </h3>
                      <div className="space-y-3">
                        {budgetInsights.filter(i => i.type === 'wasted').map((insight, idx) => (
                          <div 
                            key={idx} 
                            className="p-4 rounded-xl bg-red-950/20 border-2 border-red-900/50"
                          >
                            <div className="flex items-start justify-between mb-2">
                              <div className="flex-1 pr-3">
                                <div className="text-xs text-slate-500 mb-1">
                                  {insight.assetType === 'headline' ? '📰 Headline' : '📝 Description'}
                                </div>
                                <div className="text-sm text-white font-medium line-clamp-2">
                                  {insight.assetText}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 bg-red-500/20 text-red-300 rounded text-[10px] font-bold shrink-0">
                                CUT
                              </span>
                            </div>
                            <div className="grid grid-cols-4 gap-2 mt-3 text-xs">
                              <div>
                                <div className="text-slate-500">Cost</div>
                                <div className="font-bold text-white">{metadata?.currency || 'CZK'} {insight.cost.toFixed(0)}</div>
                              </div>
                              <div>
                                <div className="text-slate-500">Conv Rate</div>
                                <div className="font-bold text-red-400">{insight.convRate.toFixed(1)}%</div>
                              </div>
                              <div>
                                <div className="text-slate-500">CPA</div>
                                <div className="font-bold text-white">{insight.cpa.toFixed(0)}</div>
                              </div>
                              <div>
                                <div className="text-slate-500">Conv</div>
                                <div className="font-bold text-white">{insight.conversions.toFixed(0)}</div>
                              </div>
                            </div>
                            <div className="mt-3 pt-3 border-t border-red-900/30">
                              <div className="text-xs text-slate-400">{insight.recommendation}</div>
                            </div>
                          </div>
                        ))}
                        {budgetInsights.filter(i => i.type === 'wasted').length === 0 && (
                          <div className="p-4 text-center text-slate-500 text-sm">
                            ✅ No obvious wasted spend detected
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Scaling Opportunities */}
                    <div>
                      <h3 className="text-lg font-bold text-green-400 mb-4 flex items-center gap-2">
                        <span>📈</span> Scaling Opportunities
                      </h3>
                      <div className="space-y-3">
                        {budgetInsights.filter(i => i.type === 'scaling').map((insight, idx) => (
                          <div 
                            key={idx} 
                            className="p-4 rounded-xl bg-green-950/20 border-2 border-green-900/50"
                          >
                            <div className="flex items-start justify-between mb-2">
                              <div className="flex-1 pr-3">
                                <div className="text-xs text-slate-500 mb-1">
                                  {insight.assetType === 'headline' ? '📰 Headline' : '📝 Description'}
                                </div>
                                <div className="text-sm text-white font-medium line-clamp-2">
                                  {insight.assetText}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-[10px] font-bold shrink-0">
                                SCALE
                              </span>
                            </div>
                            <div className="grid grid-cols-4 gap-2 mt-3 text-xs">
                              <div>
                                <div className="text-slate-500">Cost</div>
                                <div className="font-bold text-white">{metadata?.currency || 'CZK'} {insight.cost.toFixed(0)}</div>
                              </div>
                              <div>
                                <div className="text-slate-500">Conv Rate</div>
                                <div className="font-bold text-green-400">{insight.convRate.toFixed(1)}%</div>
                              </div>
                              <div>
                                <div className="text-slate-500">CPA</div>
                                <div className="font-bold text-white">{insight.cpa.toFixed(0)}</div>
                              </div>
                              <div>
                                <div className="text-slate-500">Conv</div>
                                <div className="font-bold text-white">{insight.conversions.toFixed(0)}</div>
                              </div>
                            </div>
                            <div className="mt-3 pt-3 border-t border-green-900/30">
                              <div className="text-xs text-slate-400">{insight.recommendation}</div>
                            </div>
                          </div>
                        ))}
                        {budgetInsights.filter(i => i.type === 'scaling').length === 0 && (
                          <div className="p-4 text-center text-slate-500 text-sm">
                            💡 No obvious scaling opportunities detected
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  <div className="mt-6 p-4 bg-slate-800/50 rounded-xl">
                    <p className="text-sm text-slate-400">
                      💡 <strong className="text-white">Tip:</strong> Wasted spend = high cost + low conv rate. Scaling ops = high conv rate + low impressions + good CPA.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* CAMPAIGN LIST */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="p-6 border-b border-slate-800">
                <h2 className="text-xl font-bold text-white">Campaign Overview</h2>
                <p className="text-sm text-slate-400 mt-1">Aggregated metrics per campaign</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-950/50 text-slate-400">
                    <tr>
                      <th className="p-4 font-bold">Campaign Name</th>
                      <th className="p-4 font-bold text-right">Spend</th>
                      <th className="p-4 font-bold text-right">Impr.</th>
                      <th className="p-4 font-bold text-right">CTR</th>
                      <th className="p-4 font-bold text-right">CPC</th>
                      <th className="p-4 font-bold text-right">Conv. Rate</th>
                      <th className="p-4 font-bold text-right text-emerald-400">ROAS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {campaigns
                      .sort((a, b) => b.cost - a.cost)
                      .map((camp, idx) => {
                        const m = calcMetrics(camp);
                        return (
                          <tr key={idx} className="hover:bg-slate-800/20 transition-colors">
                            <td className="p-4 font-medium text-slate-200">{camp.name}</td>
                            <td className="p-4 text-right text-slate-400">{formatVal(camp.cost, 'curr')}</td>
                            <td className="p-4 text-right text-slate-400">{formatVal(camp.impr, 'num')}</td>
                            <td className="p-4 text-right text-slate-300 font-bold">{formatVal(m.ctr, 'pct')}</td>
                            <td className="p-4 text-right text-slate-400">{formatVal(m.cpc, 'curr')}</td>
                            <td className="p-4 text-right text-slate-300">{formatVal(m.convRate, 'pct')}</td>
                            <td className="p-4 text-right text-emerald-400 font-black">{formatVal(m.roas, 'roas')}</td>
                          </tr>
                        )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}
      </div>
    </div>
  )
}
