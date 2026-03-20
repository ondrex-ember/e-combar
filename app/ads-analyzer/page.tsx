'use client'
import { useState } from 'react'

interface CampaignData {
  name: string;
  impressions: number;
  clicks: number;
  cost: number;
  conversions: number;
  revenue: number;
}

interface CalculatedMetrics {
  ctr: number;
  cpc: number;
  cpm: number;
  convRate: number;
  roas: number;
}

export default function AdsAnalyzerPage() {
  const [data, setData] = useState<CampaignData[]>([])
  const [error, setError] = useState<string>('')
  const [activeMetric, setActiveMetric] = useState<keyof CalculatedMetrics>('roas')
  const [status, setStatus] = useState<string>('')

  // Speciální parser pro CSV, který ignoruje čárky uvnitř uvozovek (časté v textech reklam)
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

  // Převod čísla (podpora pro "1,000.50", "15.28%" atd.)
  const parseNum = (val: string) => {
    if (!val || val === '--') return 0;
    let clean = val.replace(/["'%]/g, '').replace(/\s/g, '');
    if (clean.includes(',') && clean.includes('.')) clean = clean.replace(/,/g, ''); 
    else if (clean.includes(',')) clean = clean.replace(',', '.'); 
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : num;
  }

  // --- 1. CHYTRÝ CSV IMPORTER PRO GOOGLE ADS ---
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setStatus('Čtu a analyzuji data...');
    setError('');

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) return

      try {
        const rows = text.split('\n').filter(r => r.trim() !== '')
        
        // Najdeme řádek s hlavičkami (Google Ads má nahoře název reportu a datum)
        let headerIndex = -1;
        let headers: string[] = [];
        
        for (let i = 0; i < Math.min(10, rows.length); i++) {
          const cols = parseCSVLine(rows[i]).map(c => c.toLowerCase());
          if (cols.includes('campaign') && (cols.includes('impressions') || cols.includes('impr.'))) {
            headerIndex = i;
            headers = cols;
            break;
          }
        }

        if (headerIndex === -1) {
          throw new Error("Nenalezeny sloupce 'Campaign' a 'Impr.'. Zkontrolujte formát exportu.");
        }

        const colMap = {
          campaign: headers.indexOf('campaign'),
          impr: headers.findIndex(h => h === 'impressions' || h === 'impr.'),
          clicks: headers.indexOf('clicks'),
          cost: headers.indexOf('cost'),
          conv: headers.indexOf('conversions'),
          roas: headers.findIndex(h => h === 'roas' || h === 'conv. value / cost')
        }

        if (colMap.campaign === -1 || colMap.impr === -1 || colMap.cost === -1) {
          throw new Error("Chybí klíčové sloupce (Kampaň, Náklady, Imprese).");
        }

        const campaignsMap = new Map<string, CampaignData>();
        let processedRows = 0;

        // Čtení a Agregace dat (Máme Ad report, takže musíme reklamy sčítat pod Kampaně)
        for (let i = headerIndex + 1; i < rows.length; i++) {
          const cols = parseCSVLine(rows[i]);
          if (cols.length < 5) continue;
          
          const campName = cols[colMap.campaign];
          if (!campName || campName.toLowerCase().includes('total:')) continue; // Přeskočí řádek "Celkem"

          const impr = parseNum(cols[colMap.impr]);
          const clicks = parseNum(cols[colMap.clicks]);
          const cost = parseNum(cols[colMap.cost]);
          const conv = colMap.conv !== -1 ? parseNum(cols[colMap.conv]) : 0;
          
          // MAGIE: Google nedal tržby, tak si je dopočítáme z ROAS a Nákladů
          let roasMultiplier = colMap.roas !== -1 ? parseNum(cols[colMap.roas]) : 0;
          let rev = cost * roasMultiplier;

          if (!campaignsMap.has(campName)) {
            campaignsMap.set(campName, { name: campName, impressions: 0, clicks: 0, cost: 0, conversions: 0, revenue: 0 });
          }
          
          const c = campaignsMap.get(campName)!;
          c.impressions += impr;
          c.clicks += clicks;
          c.cost += cost;
          c.conversions += conv;
          c.revenue += rev;
          
          processedRows++;
        }

        const finalData = Array.from(campaignsMap.values());
        if (finalData.length === 0) throw new Error("V CSV nebyla nalezena žádná platná data kampaní.");

        setData(finalData);
        setStatus(`Úspěšně zpracováno ${processedRows} reklam do ${finalData.length} unikátních kampaní!`);
      } catch (err: any) {
        setError(err.message);
        setStatus('');
        setData([]);
      }
    }
    reader.readAsText(file)
  }

  // --- 2. VÝPOČETNÍ JÁDRO ---
  const calculateMetrics = (impr: number, clicks: number, cost: number, conv: number, rev: number): CalculatedMetrics => ({
    ctr: impr > 0 ? (clicks / impr) * 100 : 0,
    cpc: clicks > 0 ? (cost / clicks) : 0,
    cpm: impr > 0 ? (cost / impr) * 1000 : 0,
    convRate: clicks > 0 ? (conv / clicks) * 100 : 0,
    roas: cost > 0 ? (rev / cost) : 0
  })

  const totals = data.reduce((acc, curr) => ({
    impr: acc.impr + curr.impressions,
    clicks: acc.clicks + curr.clicks,
    cost: acc.cost + curr.cost,
    conv: acc.conv + curr.conversions,
    rev: acc.rev + curr.revenue
  }), { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0 });

  const accountMetrics = calculateMetrics(totals.impr, totals.clicks, totals.cost, totals.conv, totals.rev);

  // --- 3. UI HELPERY ---
  const formatValue = (val: number, metric: keyof CalculatedMetrics) => {
    if (metric === 'roas') return val.toFixed(2) + 'x'
    if (metric === 'cpc' || metric === 'cpm') return val.toFixed(2) + ' Kč'
    return val.toFixed(2) + '%'
  }

  const metricNames: Record<keyof CalculatedMetrics, string> = {
    roas: 'ROAS (Návratnost investic)',
    ctr: 'CTR (Míra prokliku)',
    convRate: 'Konverzní poměr',
    cpc: 'Průměrná CPC (Cena za klik)',
    cpm: 'Průměrná CPM (Cena za 1000 zobrazení)'
  }

  // U negativních metrik (cpc, cpm) chceme řadit od nejmenšího, u ostatních od největšího
  const sortDirection = (metric: keyof CalculatedMetrics) => (metric === 'cpc' || metric === 'cpm') ? 1 : -1;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        
        {/* HEADER */}
        <div className="mb-10 flex justify-between items-end">
          <div>
            <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-indigo-400 mb-2">Google Ads Analyzer</h1>
            <p className="text-slate-400">Nahrajte raw export z Google Ads. My zařídíme matematiku.</p>
          </div>
          <div className="text-right text-sm">
            <span className="text-slate-500 block">Celkové náklady (Import):</span>
            <span className="font-mono text-xl text-emerald-400 font-bold">{totals.cost.toLocaleString('cs-CZ')} Kč</span>
          </div>
        </div>

        {/* UPLOAD SEKCE */}
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl mb-8 shadow-xl">
          <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-700 border-dashed rounded-xl cursor-pointer hover:bg-slate-800 transition-colors group">
            <div className="flex flex-col items-center justify-center pt-5 pb-6">
              <span className="text-4xl mb-3 group-hover:scale-110 transition-transform">📊</span>
              <p className="mb-2 text-sm text-slate-400"><span className="font-bold text-emerald-400">Klikněte pro nahrání</span> CSV souboru</p>
            </div>
            <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />
          </label>
          {status && !error && <div className="mt-4 text-emerald-400 text-sm font-bold text-center">{status}</div>}
          {error && <div className="mt-4 p-4 bg-red-950/50 border border-red-800 text-red-400 rounded-lg text-sm font-bold text-center">🚨 {error}</div>}
        </div>

        {/* DASHBOARD SEKCE */}
        {data.length > 0 && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            
            {/* HERO KARTY */}
            <h2 className="text-lg font-bold mb-4 text-slate-400 uppercase tracking-widest text-sm">Průměry za celý účet</h2>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-10">
              {(Object.keys(accountMetrics) as Array<keyof CalculatedMetrics>).map(key => (
                <div 
                  key={key} 
                  onClick={() => setActiveMetric(key)}
                  className={`p-5 rounded-xl cursor-pointer transition-all border ${activeMetric === key ? 'bg-indigo-900/40 border-indigo-500 shadow-[0_0_20px_rgba(99,102,241,0.2)]' : 'bg-slate-900 border-slate-800 hover:border-slate-700'}`}
                >
                  <div className="text-xs text-slate-400 font-bold uppercase mb-1">{key}</div>
                  <div className={`text-2xl font-black ${activeMetric === key ? 'text-white' : 'text-slate-300'}`}>
                    {formatValue(accountMetrics[key], key)}
                  </div>
                </div>
              ))}
            </div>

            {/* ŽEBŘÍČEK KAMPANÍ */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-6 gap-4">
                <h2 className="text-xl font-bold text-white">Žebříček podle metrik</h2>
                <span className="text-sm font-bold px-3 py-1 bg-slate-800 border border-slate-700 rounded text-emerald-400">
                  Seřazeno podle: {metricNames[activeMetric]}
                </span>
              </div>

              <div className="space-y-3">
                {data
                  .map(camp => {
                    const metrics = calculateMetrics(camp.impressions, camp.clicks, camp.cost, camp.conversions, camp.revenue);
                    return { ...camp, val: metrics[activeMetric] };
                  })
                  .sort((a, b) => (a.val - b.val) * sortDirection(activeMetric)) // Správné řazení
                  .map((camp, i) => {
                    // Najdeme maximum pro progress bar
                    const isReverse = sortDirection(activeMetric) === 1;
                    const maxVal = Math.max(...data.map(c => calculateMetrics(c.impressions, c.clicks, c.cost, c.conversions, c.revenue)[activeMetric]));
                    
                    // U ceny za klik (CPC) je progress bar počítán naopak (menší je lepší)
                    const widthPct = maxVal > 0 ? (isReverse ? (1 - (camp.val / maxVal)) * 100 : (camp.val / maxVal) * 100) : 0;

                    return (
                      <div key={i} className="group relative bg-slate-950/50 border border-slate-800 p-4 rounded-lg overflow-hidden">
                        {/* Background Progress Bar */}
                        <div 
                          className={`absolute top-0 left-0 h-full transition-all duration-1000 ${isReverse ? 'bg-emerald-900/20' : 'bg-indigo-900/20'}`}
                          style={{ width: `${Math.max(5, widthPct)}%` }}
                        />
                        
                        <div className="relative flex justify-between items-center z-10">
                          <div className="flex-1 truncate pr-4">
                            <h3 className="font-bold text-slate-200 truncate">{camp.name}</h3>
                            <div className="text-xs text-slate-500 mt-1 flex gap-4">
                              <span>Náklady: <b className="text-slate-400">{camp.cost.toLocaleString('cs-CZ')} Kč</b></span>
                              <span>Kliky: <b className="text-slate-400">{camp.clicks.toLocaleString('cs-CZ')}</b></span>
                              <span>Konverze: <b className="text-slate-400">{camp.conversions.toFixed(1)}</b></span>
                            </div>
                          </div>
                          <div className="text-xl font-black text-white text-right shrink-0">
                            {formatValue(camp.val, activeMetric)}
                          </div>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  )
}
