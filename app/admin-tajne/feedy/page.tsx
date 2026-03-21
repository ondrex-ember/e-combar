import { createClient } from '@supabase/supabase-js';

// Serverové načtení dat přímo ze Supabase
async function getDiscoveredFeeds() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    
    if (!supabaseUrl || !supabaseKey) return [];

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data } = await supabase
        .from('discovered_feeds')
        .select('*')
        .order('discovered_at', { ascending: false })
        .limit(100); // Zvýšíme limit na 100 posledních úlovků
        
    return data || [];
}

export default async function DiscoveredFeedsPage() {
    const feeds = await getDiscoveredFeeds();

    return (
        <div className="p-8 max-w-7xl mx-auto bg-slate-950 min-h-screen text-slate-100">
            <h1 className="text-4xl font-extrabold mb-2 text-white">Velín / Ulovené Feedy</h1>
            <p className="text-slate-400 mb-10">Přehled všech veřejných datových souborů, které e-combar Scanner objevil.</p>
            
            {/* DARK MODE TABULKA */}
            <div className="bg-slate-900 p-6 rounded-2xl shadow-xl border border-slate-800">
                <h2 className="text-xl font-bold mb-6 text-green-400">🎯 Databáze úlovků (Bez duplikátů)</h2>
                
                {feeds.length === 0 ? (
                    <div className="p-10 text-center bg-slate-800 text-slate-500 rounded-xl border border-dashed border-slate-700">
                        Zatím nebyly uloveny žádné feedy. Běžte do Feed Scanneru a pusťte sken!
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse table-auto">
                            <thead>
                                <tr className="border-b border-slate-700 text-slate-500 text-xs uppercase tracking-wider">
                                    <th className="p-4 font-semibold">Doména</th>
                                    <th className="p-4 font-semibold">URL Feedu</th>
                                    <th className="p-4 font-semibold">Typ</th>
                                    <th className="p-4 font-semibold">Uloveno</th>
                                    <th className="p-4 font-semibold text-right">Akce</th>
                                </tr>
                            </thead>
                            <tbody>
                                {feeds.map((feed: any) => (
                                    <tr key={feed.id} className="border-b border-slate-800 hover:bg-slate-800/50 transition-colors">
                                        <td className="p-4 text-sm font-medium text-white">{feed.domain}</td>
                                        <td className="p-4 text-sm text-blue-300">
                                            <a href={feed.feed_url} target="_blank" rel="noreferrer" className="hover:underline break-all">
                                                {feed.feed_url}
                                            </a>
                                        </td>
                                        <td className="p-4 text-xs">
                                            <span className="bg-green-950 text-green-300 px-3 py-1.5 rounded-full font-bold border border-green-900">
                                                {feed.content_type?.split(';')[0]}
                                            </span>
                                        </td>
                                        <td className="p-4 text-sm text-slate-400">
                                            {new Date(feed.discovered_at).toLocaleDateString('cs-CZ')}
                                        </td>
                                        {/* ➡️ TLAČÍTKO PRO ANALÝZU ➡️ */}
                                        <td className="p-4 text-right">
                                            <a 
                                                href={`https://e-combar.com/feed-analyzer?url=${encodeURIComponent(feed.feed_url)}`}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-block text-xs font-bold bg-white text-slate-950 px-4 py-2 rounded-lg hover:bg-green-400 transition-colors"
                                            >
                                                [ ANALYZOVAT XML ➡️ ]
                                            </a>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
