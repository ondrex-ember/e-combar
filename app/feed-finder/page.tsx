"use client";

import { useState, useRef, useEffect } from 'react';

type FeedResult = { url: string; source: string; contentType: string; };

export default function FeedFinderPage() {
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [results, setResults] = useState<FeedResult[]>([]);
    const [logs, setLogs] = useState<string[]>([]);
    const logsEndRef = useRef<HTMLDivElement>(null);

    // Automatické scrollování terminálu dolů
    useEffect(() => {
        if (logsEndRef.current) {
            logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [logs]);

    const addLog = (message: string) => {
        setLogs(prev => [...prev, message]);
    };

    const generatePaths = () => {
        const brands = ['heureka', 'zbozi', 'google', 'google-nakupy', 'facebook', 'glami'];
        const langs = ['cz', 'sk', 'en', 'de'];
        const years = [2024, 2025, 2026];
        const separators = ['-', '_', ''];
        
        let paths = ['/sitemap.xml', '/products.xml', '/export.xml', '/shoptet/heureka.xml'];
        brands.forEach(b => {
            paths.push(`/${b}.xml`);
            langs.forEach(l => separators.forEach(s => paths.push(`/${b}${s}${l}.xml`)));
            years.forEach(y => separators.forEach(s => paths.push(`/${b}${s}${y}.xml`)));
        });
        return [...new Set(paths)];
    };

    const runScanner = async () => {
        let targetUrl = url.trim();
        if (!targetUrl) return;
        if (!targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl;
        targetUrl = targetUrl.replace(/\/$/, "");

        setIsLoading(true);
        setResults([]);
        setLogs([]);
        addLog(`[SYSTEM] Inicializace skeneru pro cíl: ${targetUrl}`);

        const pathsToCheck = generatePaths();
        addLog(`[SYSTEM] Vygenerováno ${pathsToCheck.length} unikátních cest k otestování.`);
        addLog(`[SYSTEM] Zahajuji stealth operaci...`);

        // Testujeme adresy postupně po malých dávkách (aby prohlížeč nezamrzl)
        const batchSize = 5; 
        
        for (let i = 0; i < pathsToCheck.length; i += batchSize) {
            const batch = pathsToCheck.slice(i, i + batchSize);
            
            const promises = batch.map(async (path) => {
                const fullUrl = targetUrl + path;
                try {
                    const res = await fetch(`/api/check-url?url=${encodeURIComponent(fullUrl)}`);
                    const data = await res.json();
                    
                    if (data.isLive) {
                        addLog(`[🔥 ÚLOVĚK] Nalezen feed: ${path} (${data.contentType})`);
                        setResults(prev => [...prev, { url: fullUrl, source: 'Combinator', contentType: data.contentType }]);
                    } else {
                        addLog(`[SKIP] ${path} -> ${data.status || '404'}`);
                    }
                } catch (e) {
                    addLog(`[ERROR] Selhalo spojení pro: ${path}`);
                }
            });

            await Promise.all(promises);
            // Malinká pauza mezi dávkami pro plynulé vykreslování logů
            await new Promise(r => setTimeout(r, 50));
        }

        addLog(`[SYSTEM] Skenování dokončeno.`);
        setIsLoading(false);
    };

    return (
        <div className="max-w-7xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-10 bg-slate-50 min-h-screen text-slate-800">
            {/* Levý sloupec: Teorie (stejný jako předtím, pro zkrácení zde vypouštím vnitřní text, nech ho tam jak jsi ho měl!) */}
            <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100">
                 <h1 className="text-3xl font-bold mb-4">🕵️‍♂️ Jak se hledají skryté XML feedy?</h1>
                 <p className="text-slate-600">E-shopy potřebují XML feedy k distribuci...</p>
                 {/* ... Tady nech svůj původní text ... */}
            </div>

            {/* Pravý sloupec: Aplikace */}
            <div className="bg-slate-900 text-white p-8 rounded-xl shadow-lg h-fit sticky top-8 flex flex-col gap-4">
                <h2 className="text-2xl font-bold text-green-400">e-combar | Feed Scanner</h2>
                
                <input 
                    type="text" 
                    placeholder="Zadejte doménu (např. alza.cz)" 
                    className="p-4 bg-white rounded-lg text-slate-900 outline-none focus:ring-2 focus:ring-green-400 w-full"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isLoading && runScanner()}
                />
                
                <button 
                    onClick={runScanner} 
                    disabled={isLoading}
                    className="p-4 bg-green-400 text-slate-900 font-bold rounded-lg hover:bg-green-500 transition-colors disabled:bg-slate-700 disabled:text-slate-400"
                >
                    {isLoading ? 'Skenování probíhá...' : 'Spustit automatický sken'}
                </button>

                {/* MATRIX TERMINÁL */}
                {(logs.length > 0) && (
                    <div className="mt-4 bg-black border border-green-900 p-4 rounded-lg h-64 overflow-y-auto font-mono text-xs text-green-500 shadow-inner">
                        {logs.map((log, idx) => (
                            <div key={idx} className={log.includes('ÚLOVĚK') ? 'text-yellow-400 font-bold py-1' : 'opacity-70'}>
                                {log}
                            </div>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                )}

                {/* VÝSLEDKY */}
                {(!isLoading && logs.length > 0 && results.length === 0) && (
                    <div className="mt-4 p-4 bg-green-500/10 border-l-4 border-green-500 text-green-400 rounded-r-lg">
                        Žádné veřejné feedy nenalezeny. Dobrá práce vývojářů e-shopu! 🛡️
                    </div>
                )}

                {results.length > 0 && (
                    <div className="mt-4 space-y-4">
                        <h3 className="text-xl text-green-400 border-b border-green-900 pb-2">Nalezené feedy:</h3>
                        {results.map((item, idx) => (
                            <div key={idx} className="bg-white/5 p-4 rounded-lg border-l-4 border-yellow-400">
                                <a href={item.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline break-all font-semibold">
                                    {item.url}
                                </a>
                                <div className="flex gap-2 mt-2">
                                    <span className="text-[10px] font-bold uppercase bg-white/10 px-2 py-1 rounded">Typ: {item.contentType?.split(';')[0]}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
