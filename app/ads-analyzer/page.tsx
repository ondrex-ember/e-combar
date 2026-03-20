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

export default function AdsAnalyzerPage() {
  const [campaigns, setCampaigns] = useState<CampaignData[]>([])
  const [toneData, setToneData] = useState<Record<string, AggregatedMetrics>>({})
  const [error, setError] = useState<string>('')
  const [status, setStatus] = useState<string>('')

  // --- 1. SÉMANTICKÉ SLOVNÍKY PRO TONE OF VOICE ---
  // Rozpozná česká i anglická klíčová slova
  const rxFactual = /\d+|(xxl|cm|mm|ml|kg|%|kč|czk|eur|usd|sleva|discount|zdarma|free|stran|pages|kus|pieces|formát|format|rozměr|size|kvalit|quality|garanc|guarantee|certifik|certificat|rychl|fast|doručen|delivery|levn|cheap|cena|price)/gi;
  const rxEmotional = /(radost|joy|vzpomín|memor|zážit|experienc|lásk|love|dárek|gift|rodin|family|úsměv|smile|potěš|chvíl|moment|krásn|beautiful|srdc|heart|překvap|surpris|slz|tear|štěst|happ|emoc|emotion|úžas|amazing|miluj|daruj)/gi;

  const analyzeTone = (text: string): 'Factual' | 'Emotional' | 'Mixed' => {
    const factualScore = (text.match(rxFactual) || []).length;
    const emotionalScore = (text.match(rxEmotional) || []).length;

    // Pokud je skóre stejné nebo nulové
    if (factualScore === emotionalScore) return 'Mixed';
    return factualScore > emotionalScore ? 'Factual' : 'Emotional';
  }

  // --- 2. BEZPEČNÝ CSV PARSER ---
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

  // Opravený parser čísel (řeší 3,436 i 15.28% správně)
  const parseNum = (val: string) => {
    if (!val || val === '--') return 0;
    let clean = val.replace(/["'% \xA0]/g, '');
    
    // Pokud končí na čárku a dvě čísla (EU formát: 1234,50)
    if (/,(\d{1,2})$/.test(clean) && !clean.includes('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      // US formát (1,234.50) - čárky jsou tisíce, můžeme je smazat
      clean = clean.replace(/,/g, '');
    }
    
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : num;
  }

  // --- 3. HLAVNÍ LOGIKA IMPORTU ---
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setStatus('Parsing and analyzing Tone of Voice...');
    setError('');

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (!text) return

      try {
        const rows = text.split('\n').filter(r => r.trim() !== '')
        let headerIndex = -1;
        let headers: string[] = [];
        
        for (let i = 0; i < Math.min(15, rows.length); i++) {
          const cols = parseCSVLine(rows[i]).map(c => c.toLowerCase());
          if (cols.includes('campaign') && (cols.includes('impressions') || cols.includes('impr.'))) {
            headerIndex = i;
            headers = cols;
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
          roas: headers.findIndex(h => h === 'roas' || h === 'conv. value / cost')
        }

        // Najdeme všechny sloupce, kde se schovává text reklam (Headlines, Descriptions)
        const textCols = headers.reduce((acc, h, idx) => {
          if (h.includes('headline') || h.includes('description')) acc.push(idx);
          return acc;
        }, [] as number[]);

        if (colMap.campaign === -1 || colMap.impr === -1 || colMap.cost === -1) {
          throw new Error("Missing required columns: Campaign, Impressions, or Cost.");
        }

        const campMap = new Map<string, CampaignData>();
        const toneAgg: Record<string, AggregatedMetrics> = {
          Factual: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
          Emotional: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 },
          Mixed: { impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 }
        };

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
          let roasMultiplier = colMap.roas !== -1 ? parseNum(cols[colMap.roas]) : 0;
          let rev = cost * roasMultiplier;

          // -- A/B TEST: Analýza textu reklamy --
          let adText = textCols.map(idx => cols[idx] || '').join(' ');
          const tone = analyzeTone(adText);

          // Přičtení do Tone statistik
          toneAgg[tone].impr += impr;
          toneAgg[tone].clicks += clicks;
          toneAgg[tone].cost += cost;
          toneAgg[tone].conv += conv;
          toneAgg[tone].rev += rev;
          toneAgg[tone].adCount += 1;

          // Přičtení do Kampaňových statistik
          if (!campMap.has(campName)) {
            campMap.set(campName, { name: campName, impr: 0, clicks: 0, cost: 0, conv: 0, rev: 0, adCount: 0 });
          }
          const c = campMap.get(campName)!;
          c.impr += impr; c.clicks += clicks; c.cost += cost; c.conv += conv; c.rev += rev; c.adCount += 1;
          
          processedRows++;
        }

        setCampaigns(Array.from(campMap.values()));
        setToneData(toneAgg);
        setStatus(`Successfully analyzed ${processedRows} ads.`);
      } catch (err: any) {
        setError(err.message);
        setStatus('');
      }
    }
    reader.readAsText(file)
  }

  // --- 4. VÝPOČTY A FORMÁTOVÁNÍ ---
  const calcMetrics = (d: AggregatedMetrics): CalculatedMetrics => ({
    ctr: d.impr > 0 ? (d.clicks / d.impr) * 100 : 0,
    cpc: d.clicks > 0 ? (d.cost / d.clicks) : 0,
    cpm: d.impr > 0 ? (d.cost / d.impr) * 1000 : 0,
    convRate: d.clicks > 0 ? (d.conv / d.clicks) * 100 : 0,
    roas: d.cost > 0 ? (d.rev / d.cost) : 0
  })

  const formatVal = (val: number, type: 'pct' | 'curr' | 'num' | 'roas') => {
    if (type === 'roas') return val.toFixed(2) + 'x';
    if (type === 'pct') return val.toFixed(2) + '%';
    if (type === 'curr') return '$' + val.toFixed(2);
    return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        
        {/* HEADER */}
        <div className="mb-10">
          <h1 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-indigo-400 mb-2">
            Tone of Voice Analyzer
          </h1>
          <p className="text-slate-400">Upload Ad-level export. AI will classify copy into <strong className="text-blue-400">Factual</strong> vs <strong className="text-rose-400">Emotional</strong> and evaluate performance.</p>
        </div>

        {/* UPLOAD SEKCE */}
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl mb-8 shadow-xl">
          <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-slate-700 border-dashed rounded-xl cursor-pointer hover:bg-slate-800 transition-colors group">
            <div className="flex flex-col items-center justify-center">
              <p className="text-sm text-slate-400"><span className="font-bold text-emerald-400">Click to upload</span> Ad Report CSV</p>
            </div>
            <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />
          </label>
          {status && !error && <div className="mt-4 text-emerald-400 text-sm font-bold text-center">{status}</div>}
          {error && <div className="mt-4 p-4 bg-red-950/50 border border-red-800 text-red-400 rounded-lg text-sm font-bold text-center">🚨 {error}</div>}
        </div>

        {/* VÝSLEDKY */}
        {Object.keys(toneData).length > 0 && (
          <div className="animate-in fade-in duration-500 space-y-8">
            
            {/* A/B TEST DASHBOARD */}
            <div>
              <h2 className="text-xl font-bold text-white mb-4">A/B Test: Copywriting Tone</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* FACTUAL CARD */}
                {['Factual', 'Emotional'].map(tone => {
                  const data = toneData[tone];
                  const m = calcMetrics(data);
                  const isFact = tone === 'Factual';
                  
                  // Simple comparison logic
                  const otherTone = isFact ? 'Emotional' : 'Factual';
                  const mOther = calcMetrics(toneData[otherTone]);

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
                            {m.ctr > mOther.ctr && <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full">Winner</span>}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-400 uppercase font-bold mb-1">ROAS</p>
                          <p className="text-2xl font-black text-white flex items-center gap-2">
                            {formatVal(m.roas, 'roas')}
                            {m.roas > mOther.roas && <span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-400 rounded-full">Winner</span>}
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
                            {m.cpc < mOther.cpc && <span className="text-[10px] px-1.5 py-0.5 bg-emerald-900/50 text-emerald-400 rounded">Cheaper</span>}
                          </p>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* CAMPAIGN LIST (Spodek) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl mt-8">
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
                      .sort((a, b) => b.cost - a.cost) // Seřazeno dle útraty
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
