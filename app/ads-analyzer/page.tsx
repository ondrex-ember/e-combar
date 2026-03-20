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

interface ReportMetadata {
  dateRange: string;
  currency: string;
  totalRows: number;
}

interface CampaignTypeData {
  name: string;
  label: string;
  data: AggregatedMetrics;
}

export default function AdsAnalyzerPage() {
  const [campaigns, setCampaigns] = useState<CampaignData[]>([])
  const [toneByType, setToneByType] = useState<Record<string, Record<string, AggregatedMetrics>>>({})
  const [brandByType, setBrandByType] = useState<Record<string, Record<string, AggregatedMetrics>>>({})
  const [topHeadlines, setTopHeadlines] = useState<AssetPerformance[]>([])
  const [topDescriptions, setTopDescriptions] = useState<AssetPerformance[]>([])
  const [headlinePositions, setHeadlinePositions] = useState<PositionPerformance[]>([])
  const [headlineLengths, setHeadlineLengths] = useState<LengthBucket[]>([])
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

  // === CSV PARSER ===
  const parseCSVLine = (text: string) => {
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
        else if (ch === ',') { ret.push(value.trim()); value = ''; } 
        else { value += ch; }
      }
    }
    ret.push(value.trim());
    return ret;
  }

  const parseNum = (val: string) => {
    if (!val || val === '--' || val === ' --') return 0;
    let clean = val.replace(/["'% \xA0]/g, '');
    
    // EU format check (1234,50)
    if (/,(\d{1,2})$/.test(clean) && !clean.includes('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      // US format (1,234.50)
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
        
        // Find header row
        for (let i = 0; i < Math.min(15, rows.length); i++) {
          const cols = parseCSVLine(rows[i]).map(c => c.toLowerCase());
          if (cols.includes('campaign') && (cols.includes('impressions') || cols.includes('impr.'))) {
            headerIndex = i;
            headers = cols;
            
            // Detect currency from header row area
            const currencyMatch = rows[i].match(/\b(czk|eur|usd|gbp|pln|huf|ron|sek|nok|dkk)\b/i);
            if (currencyMatch) {
              currency = currencyMatch[1].toUpperCase();
            }
            break;
          }
        }

        if (headerIndex === -1) throw new Error("Headers missing. Check CSV format.");

        const colMap = {
          campaign: headers.indexOf('campaign'),
          impr: headers.findIndex(h => h === 'impressions' || h === 'impr.'),
          clicks: headers.indexOf('clicks'),
          cost: headers.indexOf('cost'),
          conv: headers.indexOf('conversions'),
          convValue: headers.findIndex(h => h === 'conv. value' || h === 'conversion value'),
          roas: headers.findIndex(h => h === 'roas' || h === 'conv. value / cost'),
          ctr: headers.indexOf('ctr'),
          convRate: headers.findIndex(h => h === 'conv. rate' || h === 'conv rate'),
          cpc: headers.findIndex(h => h === 'avg. cpc' || h === 'cpc'),
          currencyCode: headers.findIndex(h => h === 'currency code' || h === 'currency')
        }

        // Detect currency from currency code column if available
        if (colMap.currencyCode !== -1) {
          // Sample first data row to get currency
          for (let i = headerIndex + 1; i < Math.min(headerIndex + 10, rows.length); i++) {
            const cols = parseCSVLine(rows[i]);
            const currencyFromCol = cols[colMap.currencyCode];
            if (currencyFromCol && currencyFromCol.length === 3) {
              currency = currencyFromCol.toUpperCase();
              break;
            }
          }
        }

        // Validate required columns
        if (colMap.campaign === -1 || colMap.impr === -1 || colMap.cost === -1) {
          throw new Error("Missing required columns: Campaign, Impressions, or Cost.");
        }

        // Validate we have either conversions data or at least clicks
        if (colMap.clicks === -1) {
          throw new Error("Missing required column: Clicks.");
        }

        // Find all text columns (Headlines, Descriptions)
        const headlineCols = headers.reduce((acc, h, idx) => {
          if (h.includes('headline') && !h.includes('position')) acc.push(idx);
          return acc;
        }, [] as number[]);

        const headlinePositionCols = headers.reduce((acc, h, idx) => {
          if (h.includes('headline') && h.includes('position')) acc.push(idx);
          return acc;
        }, [] as number[]);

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

        const brandByType: Record<string, Record<string, AggregatedMetrics>> = {
          CW: {
            Brand: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            'Non-Brand': { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          },
          ST: {
            Brand: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            'Non-Brand': { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          },
          GN: {
            Brand: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            'Non-Brand': { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          },
          Other: {
            Brand: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
            'Non-Brand': { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
          }
        };

        // Asset tracking
        const headlineMap = new Map<string, { clicks: number, impr: number, cost: number, conv: number }>();
        const descriptionMap = new Map<string, { clicks: number, impr: number, cost: number, conv: number }>();
        
        // Position tracking
        const positionMap = new Map<number, { clicks: number, impr: number, conv: number, adCount: number }>();
        
        // Length tracking
        const lengthMap = new Map<string, { clicks: number, impr: number, conv: number, adCount: number }>();

        let processedRows = 0;

        for (let i = headerIndex + 1; i < rows.length; i++) {
          const cols = parseCSVLine(rows[i]);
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
            // ROAS column exists (format: "3.66x" or just number)
            let roasMultiplier = parseNum(cols[colMap.roas]);
            rev = cost * roasMultiplier;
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

          // Track headline positions
          for (let i = 0; i < headlineCols.length; i++) {
            const headline = cols[headlineCols[i]];
            const positionCol = headlinePositionCols[i];
            
            if (headline && headline !== '--' && headline.trim() !== '' && positionCol !== undefined) {
              const positionValue = cols[positionCol];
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
          }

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
          });

          // Analyze tone
          let adText = [...headlines, ...descriptions].join(' ');
          const tone = analyzeTone(adText);
          const brand = analyzeBrand(adText);
          const campaignType = getCampaignType(campName);

          // Aggregate by tone per campaign type
          const toneData = toneByType[campaignType][tone];
          toneData.impr += impr;
          toneData.clicks += clicks;
          toneData.cost += cost;
          toneData.conv += conv;
          toneData.rev += rev;
          toneData.adCount += 1;

          // Aggregate by brand per campaign type
          const brandData = brandByType[campaignType][brand];
          brandData.impr += impr;
          brandData.clicks += clicks;
          brandData.cost += cost;
          brandData.conv += conv;
          brandData.rev += rev;
          brandData.adCount += 1;

          // Aggregate by campaign
          if (!campMap.has(campName)) {
            campMap.set(campName, { name: campName, impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 });
          }
          const c = campMap.get(campName)!;
          c.impr += impr; c.clicks += clicks; c.cost += cost; c.conv += conv; c.rev += rev; c.adCount += 1;
          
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

        setCampaigns(Array.from(campMap.values()));
        setToneByType(toneByType);
        setBrandByType(brandByType);
        setTopHeadlines(headlinePerf);
        setTopDescriptions(descriptionPerf);
        setHeadlinePositions(positionPerf);
        setHeadlineLengths(lengthBuckets);
        setMetadata({
          dateRange: dateRange || 'Date range not detected',
          currency: currency,
          totalRows: processedRows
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
          <p className="text-slate-400 text-lg">Upload your ad-level export. I will classify copy by <strong className="text-blue-400">Tone</strong>, <strong className="text-purple-400">Brand Presence</strong>, and identify <strong className="text-emerald-400">top-performing assets</strong>.</p>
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

            {/* TONE ANALYSIS BY CAMPAIGN TYPE */}
            {['CW', 'ST', 'GN'].map(campaignType => {
              const toneData = toneByType[campaignType];
              if (!toneData) return null;
              
              // Check if this campaign type has any data
              const totalAds = Object.values(toneData).reduce((sum, d) => sum + d.adCount, 0);
              if (totalAds === 0) return null;

              const typeLabels: Record<string, string> = {
                CW: 'CW - Brandové kampaně',
                ST: 'ST - Strategické kampaně',
                GN: 'GN - Generické kampaně'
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
                        </div>
                      )
                    })}
                  </div>
                </div>
              );
            })}

            {/* BRAND ANALYSIS BY CAMPAIGN TYPE */}
            {['CW', 'ST', 'GN'].map(campaignType => {
              const brandData = brandByType[campaignType];
              if (!brandData) return null;
              
              // Check if this campaign type has any data
              const totalAds = Object.values(brandData).reduce((sum, d) => sum + d.adCount, 0);
              if (totalAds === 0) return null;

              const typeLabels: Record<string, string> = {
                CW: 'CW - Brandové kampaně',
                ST: 'ST - Strategické kampaně',
                GN: 'GN - Generické kampaně'
              };

              const typeColors: Record<string, string> = {
                CW: 'from-amber-500 to-orange-500',
                ST: 'from-cyan-500 to-blue-500',
                GN: 'from-violet-500 to-purple-500'
              };

              return (
                <div key={`brand-${campaignType}`}>
                  <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                    <span className={`w-1 h-8 bg-gradient-to-b ${typeColors[campaignType]} rounded-full`}></span>
                    Brand Presence: {typeLabels[campaignType]}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {['Brand', 'Non-Brand'].map(brand => {
                      const data = brandData[brand];
                      if (data.adCount === 0) return null;
                      
                      const m = calcMetrics(data);
                      const isBrand = brand === 'Brand';
                      
                      const otherBrand = isBrand ? 'Non-Brand' : 'Brand';
                      const otherData = brandData[otherBrand];
                      const mOther = calcMetrics(otherData);

                      return (
                        <div key={brand} className={`relative p-6 rounded-2xl border-2 ${isBrand ? 'bg-purple-950/20 border-purple-900/50' : 'bg-slate-900/20 border-slate-800'}`}>
                          <div className="flex justify-between items-center mb-6 border-b border-slate-800 pb-4">
                            <div>
                              <h3 className={`text-2xl font-black ${isBrand ? 'text-purple-400' : 'text-slate-400'}`}>
                                {brand}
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
                              <p className="text-xs text-slate-400 uppercase font-bold mb-1">Conv. Rate</p>
                              <p className="text-2xl font-black text-white flex items-center gap-2">
                                {formatVal(m.convRate, 'pct')}
                                {otherData.adCount > 0 && m.convRate > mOther.convRate && <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full">Winner</span>}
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
                      const maxCTR = Math.max(...headlinePositions.map(p => p.ctr));
                      const maxConvRate = Math.max(...headlinePositions.map(p => p.convRate));
                      const ctrIntensity = pos.ctr / maxCTR;
                      const convIntensity = pos.convRate / maxConvRate;
                      
                      return (
                        <div 
                          key={pos.position} 
                          className="relative p-4 rounded-xl border-2 transition-all hover:scale-105 cursor-pointer"
                          style={{
                            backgroundColor: `rgba(16, 185, 129, ${convIntensity * 0.2})`,
                            borderColor: `rgba(16, 185, 129, ${convIntensity * 0.6})`
                          }}
                        >
                          <div className="text-center">
                            <div className="text-xs text-slate-500 font-bold mb-1">Position</div>
                            <div className="text-3xl font-black text-white mb-3">{pos.position}</div>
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
                      const maxCTR = Math.max(...headlineLengths.map(b => b.ctr));
                      const maxConvRate = Math.max(...headlineLengths.map(b => b.convRate));
                      const isBest = bucket.convRate === maxConvRate;
                      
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
                                    style={{ width: `${(bucket.ctr / maxCTR) * 100}%` }}
                                  ></div>
                                </div>
                                <div>
                                  <div className="text-xs text-slate-400 mb-1">Conv Rate</div>
                                  <div className="text-lg font-bold text-emerald-400">{bucket.convRate.toFixed(2)}%</div>
                                  <div 
                                    className="mt-1 h-1 rounded-full bg-emerald-500/30"
                                    style={{ width: `${(bucket.convRate / maxConvRate) * 100}%` }}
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
