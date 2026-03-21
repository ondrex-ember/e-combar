"use client";

import { useState, useRef, useEffect } from 'react';

type FeedResult = { url: string; source: string; contentType: string; };

export default function FeedFinderPage() {
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [results, setResults] = useState<FeedResult[]>([]);
    const [logs, setLogs] = useState<string[]>([]);
    
    const logsEndRef = useRef<HTMLDivElement>(null);
    const stopScanRef = useRef<boolean>(false); // 🛑 Reference pro zastavení

    useEffect(() => {
        if (logsEndRef.current) {
            logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [logs]);

    const addLog = (message: string) => {
        setLogs(prev => [...prev, message]);
    };

    const stopScanner = () => {
        stopScanRef.current = true;
        addLog(`[SYSTEM] 🛑 Zastavuji skenování... dokončuji aktuální dávku.`);
    };

    const generatePaths = () => {
        // Obohaceno o mezinárodní a specifičtější názvy (shopping, merchant, catalog...)
        const brands = [
            'heureka', 'zbozi', 'google', 'google-nakupy', 'google-shopping', 'google-merchant', 
            'facebook', 'facebook-catalog', 'meta', 'glami', 'favi', 'srovnanicen', 'modio', 
            'homago', 'srovname', 'nejlepsiceny', 'biano', 'shopalike', 'hledejceny', 
            'hyperzbozi', 'alza', 'kaufland', 'allegro', 'pricemania', 'ceneo', 'compari'
        ];
        const langs = ['cz', 'sk', 'en', 'de', 'pl', 'hu', 'ro']; // Přidány další CEE jazyky
        const years = [2024, 2025, 2026];
        const separators = ['-', '_', ''];
        
        let paths = ['/sitemap.xml', '/products.xml', '/export.xml', '/shoptet/heureka.xml', '/shoptet/zbozi.xml'];
        
        brands.forEach(b => {
            paths.push(`/${b}.xml`);
            paths.push(`/${b}.csv`);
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
        stopScanRef.current = false; // Reset stopek
        setResults([]);
        setLogs([]);
        addLog(`[SYSTEM] Inicializace skeneru pro cíl: ${targetUrl}`);

        const pathsToCheck = generatePaths();
        addLog(`[SYSTEM] Vygenerováno ${pathsToCheck.length} unikátních cest.`);

        const batchSize = 5; 
        
        for (let i = 0; i < pathsToCheck.length; i += batchSize) {
            // 🛑 Kontrola, zda uživatel neklikl na STOP
            if (stopScanRef.current) {
                addLog(`[SYSTEM] Skenování bylo manuálně přerušeno.`);
                break; 
            }

            const batch = pathsToCheck.slice(i, i + batchSize);
            const promises = batch.map(async (path) => {
                const fullUrl = targetUrl + path;
                try {
                    const res = await fetch(`/api/check-url?url=${encodeURIComponent(fullUrl)}`);
                    const data = await res.json();
                    
                    if (data.isLive) {
                        addLog(`[🔥 ÚLOVĚK] Nalezen feed: ${path} (${data.contentType})`);
                        setResults(prev => [...prev, { url: fullUrl, source: 'Combinator', contentType: data.contentType }]);
                        
                        // 💾 Odeslání do naší databáze (na pozadí, nečekáme na odpověď)
                        fetch('/api/save-feed', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ domain: targetUrl, feed_url: fullUrl, content_type: data.contentType })
                        }).catch(() => {}); // Ignorujeme chyby, ať to nezpomalí sken
                        
                    } else {
                        addLog(`[SKIP] ${path} -> ${data.status || '404'}`);
                    }
                } catch (e) {
                    addLog(`[ERROR] Selhalo spojení pro: ${path}`);
                }
            });

            await Promise.all(promises);
            await new Promise(r => setTimeout(r, 40));
        }

        if (!stopScanRef.current) addLog(`[SYSTEM] Skenování dokončeno.`);
        setIsLoading(false);
    };

    return (
        <div className="max-w-7xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-10 bg-slate-50 min-h-screen text-slate-800">
            {/* Levý sloupec necháme stejný, jako v předchozí zprávě... */}
            <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100 h-fit">
                 {/* Zde si nech ten svůj text o edukaci */}
                 <h1 className="text-3xl font-bold mb-4">🕵️‍♂️ Jak se hledají skryté XML feedy?</h1>
                 <p className="mb-6 text-slate-600">E-shopy potřebují datové feedy k distribuci...</p>
                 {/* ... atd ... */}
            </div>

            {/* Pravý sloupec: Aplikace */}
            <div className="bg-slate-900 text-white p-8 rounded-xl shadow-lg h-fit sticky top-8 flex flex-col gap-4">
                <h2 className="text-2xl font-bold text-green-400">e-combar | Feed Scanner</h2>
                
                <input 
                    type="text" 
                    placeholder="Zadejte doménu (např. rohlik.cz)" 
                    className="p-4 bg-white rounded-lg text-slate-900 outline-none focus:ring-2 focus:ring-green-400 w-full font-medium"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isLoading && runScanner()}
                    disabled={isLoading}
                />
                
                <div className="flex gap-4">
                    <button 
                        onClick={runScanner} 
                        disabled={isLoading}
                        className="flex-1 p-4 bg-green-400 text-slate-900 font-bold rounded-lg hover:bg-green-500 transition-colors disabled:bg-slate-700 disabled:text-slate-400"
                    >
                        {isLoading ? 'Skenování probíhá...' : 'Spustit sken'}
                    </button>
                    
                    {/* 🛑 STOP Tlačítko (zobrazí se jen při skenování) */}
                    {isLoading && (
                        <button 
                            onClick={stopScanner}
                            className="p-4 bg-red-500 text-white font-bold rounded-lg hover:bg-red-600 transition-colors"
                        >
                            STOP
                        </button>
                    )}
                </div>

                {/* MATRIX TERMINÁL */}
                {(logs.length > 0) && (
                    <div className="mt-4 bg-black border border-green-900 p-4 rounded-lg h-72 overflow-y-auto font-mono text-sm text-green-500 shadow-inner">
                        {logs.map((log, idx) => (
                            <div key={idx} className={log.includes('ÚLOVĚK') ? 'text-yellow-400 font-bold py-1' : log.includes('🛑') ? 'text-red-400 font-bold py-1' : 'opacity-70'}>
                                {log}
                            </div>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                )}

                {/* VÝSLEDKY ... (stejné jako předtím) */}
                {results.length > 0 && (
                    <div className="mt-4 space-y-4">
                        <h3 className="text-xl text-green-400 border-b border-green-900 pb-2">Nalezené feedy:</h3>
                        {results.map((item, idx) => (
                            <div key={idx} className="bg-white/5 p-4 rounded-lg border-l-4 border-yellow-400">
                                <a href={item.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline break-all font-semibold">{item.url}</a>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
