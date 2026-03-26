"use client";

import { useState, useRef, useEffect } from 'react';

type FeedResult = { url: string; source: string; contentType: string; };

export default function FeedFinderPage() {
    const [url, setUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [results, setResults] = useState<FeedResult[]>([]);
    const [logs, setLogs] = useState<string[]>([]);
    
    // Nové state pro manuální vložení feedu
    const [manualFeedUrl, setManualFeedUrl] = useState('');
    const [isSavingManual, setIsSavingManual] = useState(false);
    
    const logsEndRef = useRef<HTMLDivElement>(null);
    const stopScanRef = useRef<boolean>(false);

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
        addLog(`[SYSTEM] 🛑 Zastavuji skenování...`);
    };

    const generatePaths = () => {
        const brands = ['heureka', 'zbozi', 'google', 'google-shopping', 'meta', 'glami', 'favi', 'srovnanicen', 'modio', 'homago', 'biano', 'alza', 'kaufland', 'allegro'];
        const langs = ['cz', 'sk', 'en', 'de', 'pl', 'hu', 'ro'];
        const separators = ['-', '_', ''];
        let paths = ['/sitemap.xml', '/products.xml', '/export.xml', '/shoptet.xml', '/feed.xml', '/feeds.xml', '/products.csv', '/export.csv', '/google.xml', '/heureka.xml', '/zbozi.xml'];

        brands.forEach(b => {
            paths.push(`/${b}.xml`);
            langs.forEach(l => {
                separators.forEach(s => {
                    paths.push(`/${b}${s}${l}.xml`);
                });
            });
        });
        return [...new Set(paths)];
    };

    const runScanner = async () => {
        if (!url) return;
        setIsLoading(true);
        let targetUrl = url;
        if (!targetUrl.startsWith('http')) {
            targetUrl = 'https://' + targetUrl;
        }
        if (targetUrl.endsWith('/')) {
            targetUrl = targetUrl.slice(0, -1);
        }

        stopScanRef.current = false;
        setResults([]);
        setLogs([]);
        addLog(`[SYSTEM] Inicializace skeneru pro: ${targetUrl}`);

        const pathsToCheck = generatePaths();
        addLog(`[SYSTEM] Vygenerováno ${pathsToCheck.length} cest.`);

        const batchSize = 3; // Sníženo pro větší nenápadnost
        
        for (let i = 0; i < pathsToCheck.length; i += batchSize) {
            if (stopScanRef.current) break;

            const batch = pathsToCheck.slice(i, i + batchSize);
            await Promise.all(batch.map(async (path) => {
                const fullUrl = targetUrl + path;
                try {
                    const res = await fetch(`/api/check-url?url=${encodeURIComponent(fullUrl)}`);
                    const data = await res.json();
                    
                    if (data.isLive) {
                        addLog(`[🔥 ÚLOVĚK] Nalezen: ${path}`);
                        setResults(prev => [...prev, { url: fullUrl, source: 'Combinator', contentType: data.contentType }]);
                        
                        // Uložení do DB
                        fetch('/api/save-feed', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ domain: targetUrl, feed_url: fullUrl, content_type: data.contentType })
                        }).catch(() => {});
                    } else if (data.status === 200) {
                        // Přidána detekce Soft 404 pro lepší UI feedback
                        addLog(`[⚠️ SOFT 404] ${path} (Vrátil 200, ale je to web)`);
                    } else {
                        addLog(`[SKIP] ${path} -> ${data.status || '404'}`);
                    }
                } catch (e) {
                    addLog(`[FAIL] ${path} (Server Error)`);
                }
            }));
            // Pauza mezi dávkami pro plynulost
            await new Promise(r => setTimeout(r, 100));
        }

        addLog(`[SYSTEM] Hotovo.`);
        setIsLoading(false);
    };

    // Nová funkce pro uložení manuálně zadaného feedu
    const saveManualFeed = async () => {
        if (!manualFeedUrl) return;
        setIsSavingManual(true);
        
        let finalUrl = manualFeedUrl.trim();
        if (!finalUrl.startsWith('http')) {
            finalUrl = 'https://' + finalUrl;
        }

        try {
            // Extrahujeme doménu přímo z vložené URL
            const urlObj = new URL(finalUrl);
            const domain = `${urlObj.protocol}//${urlObj.hostname}`;
            const contentType = finalUrl.toLowerCase().endsWith('.csv') ? 'text/csv' : 'application/xml';

            await fetch('/api/save-feed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ domain: domain, feed_url: finalUrl, content_type: contentType })
            });

            // Přidáme do výsledků, aby to bylo hned vidět v UI
            setResults(prev => [{ url: finalUrl, source: 'Manual', contentType: 'Manuální vstup' }, ...prev]);
            addLog(`[💾 ULOŽENO] Manuálně přidán feed: ${finalUrl}`);
            setManualFeedUrl(''); // Vyčištění pole po uložení
        } catch (error) {
            addLog(`[❌ CHYBA] Neplatná URL nebo chyba uložení: ${manualFeedUrl}`);
        } finally {
            setIsSavingManual(false);
        }
    };

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-8 max-w-7xl mx-auto font-inter mt-16 text-slate-900">
            {/* LEVÝ PANEL - TEXTY */}
            <div>
                <h1 className="text-4xl font-extrabold mb-4 text-slate-900 tracking-tight">Otevřené XML Feedy: Zlatý důl e-commerce.</h1>
                <p className="text-lg text-slate-700 leading-relaxed">
                    E-shopy z celého světa exportují své kompletní produktové portfolio, ceny, marže a skladové dostupnosti do XML/CSV feedů, které odesílají do srovnávačů jako Heureka, Zboží.cz, Google Nákupy atd.
                </p>
                <div className="mt-6 p-6 bg-slate-100 rounded-lg border-l-4 border-slate-900 shadow-sm">
                    <p className="text-slate-800 font-semibold mb-2">Jak vzniká zranitelnost?</p>
                    <p className="text-slate-600">
                        Většina menších a středních e-shopů tyto exportní URL adresy nijak nechrání tokenem ani heslem. Každý, kdo tuto URL odhalí, má přístup k "živému ceníku" a interním informacím e-shopu. Nástroj výše používá slovníkový útok (brute-force) na standardní cesty e-shopových platforem a hledá nepřipnuté exporty.
                    </p>
                </div>
                
                <h3 className="mt-8 text-xl font-bold text-slate-900 mb-2">Pokročilé (Dorking)</h3>
                <div className="bg-slate-900 text-green-400 font-mono p-4 rounded-lg text-sm shadow-md">
                    <div>site:*.cz inurl:heureka filetype:xml</div>
                    <div>site:*.sk inurl:zbozi filetype:xml</div>
                    <div>inurl:google-shopping filetype:xml</div>
                </div>
                <p className="mt-2 text-slate-600 text-sm">Využití pokročilých operátorů vyhledávače Google.</p>

                <div className="mt-8 bg-yellow-50 border-l-4 border-yellow-400 p-4 text-sm text-slate-700">
                    <strong>Bezpečnostní riziko:</strong> Pokud feed není chráněn tokenem, kdokoliv může sledovat vaše ceny a skladové zásoby v reálném čase.
                </div>
            </div>

            {/* PRAVÝ PANEL - APLIKACE */}
            <div className="bg-slate-900 text-white p-8 rounded-xl shadow-lg h-fit sticky top-8 flex flex-col gap-4">
                <h2 className="text-2xl font-bold text-green-400">e-combar | Feed Scanner</h2>
                
                <input 
                    type="text" 
                    placeholder="Zadejte doménu (např. rohlik.cz)" 
                    className="p-4 bg-white rounded-lg text-slate-900 outline-none w-full font-medium"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isLoading && runScanner()}
                />
                
                <div className="flex gap-4">
                    <button onClick={runScanner} disabled={isLoading} className="flex-1 p-4 bg-green-400 text-slate-900 font-bold rounded-lg hover:bg-green-500 disabled:bg-slate-700">
                        {isLoading ? 'Pracuji...' : 'Spustit automatický sken'}
                    </button>
                    {isLoading && (
                        <button onClick={stopScanner} className="p-4 bg-red-500 text-white font-bold rounded-lg hover:bg-red-600">STOP</button>
                    )}
                </div>

                {/* MANUÁLNÍ ULOŽENÍ FEEDU */}
                <div className="mt-4 pt-4 border-t border-slate-700">
                    <h3 className="text-sm font-semibold text-slate-400 mb-2 uppercase tracking-wider">Máte přímou URL feedu?</h3>
                    <div className="flex gap-2">
                        <input 
                            type="text" 
                            placeholder="https://eshop.cz/feed.xml" 
                            className="p-3 bg-slate-800 border border-slate-700 rounded-lg text-white outline-none w-full text-sm focus:border-blue-500"
                            value={manualFeedUrl}
                            onChange={(e) => setManualFeedUrl(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && !isSavingManual && saveManualFeed()}
                        />
                        <button 
                            onClick={saveManualFeed} 
                            disabled={isSavingManual || !manualFeedUrl} 
                            className="px-4 py-3 bg-blue-500 text-white text-sm font-bold rounded-lg hover:bg-blue-600 disabled:bg-slate-700 disabled:text-slate-500 whitespace-nowrap transition-colors"
                        >
                            {isSavingManual ? 'Ukládám...' : 'Uložit feed'}
                        </button>
                    </div>
                </div>

                {logs.length > 0 && (
                    <div className="mt-4 bg-black border border-green-900 p-4 rounded-lg h-72 overflow-y-auto font-mono text-sm text-green-500 shadow-inner">
                        {logs.map((log, idx) => (
                            <div key={idx} className={
                                log.includes('ÚLOVĚK') ? 'text-yellow-400 font-bold py-1' : 
                                log.includes('ULOŽENO') ? 'text-blue-400 font-bold py-1' :
                                log.includes('SOFT 404') ? 'text-orange-400 py-0.5' :
                                log.includes('🛑') || log.includes('CHYBA') ? 'text-red-400' : 'opacity-70'
                            }>
                                {log}
                            </div>
                        ))}
                        <div ref={logsEndRef} />
                    </div>
                )}

                {results.length > 0 && (
                    <div className="mt-4 space-y-4">
                        <h3 className="text-xl text-green-400 border-b border-green-900 pb-2">Nalezené feedy:</h3>
                        {results.map((item, idx) => (
                            <div key={idx} className={`bg-white/5 p-4 rounded-lg border-l-4 flex flex-col gap-1 ${item.source === 'Manual' ? 'border-blue-500' : 'border-yellow-400'}`}>
                                <a href={item.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline break-all font-semibold">
                                    {item.url}
                                </a>
                                <span className="text-xs text-slate-400 uppercase tracking-widest">{item.contentType || 'Neznámý formát'}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
