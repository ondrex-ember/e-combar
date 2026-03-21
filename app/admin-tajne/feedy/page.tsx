// Tento kousek kódu můžeš vložit do svého existujícího admin panelu
import { createClient } from '@supabase/supabase-js';

// Serverová komponenta v Next.js to umí vytáhnout rovnou
async function getDiscoveredFeeds() {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data } = await supabase
        .from('discovered_feeds')
        .select('*')
        .order('discovered_at', { ascending: false })
        .limit(50); // Zobrazíme posledních 50 úlovků
    return data || [];
}

export default async function AdminTajnePage() {
    // Tady máš nějaký svůj současný kód...
    
    // Načtení našich nových feedů
    const feeds = await getDiscoveredFeeds();

    return (
        <div className="p-8">
            <h1 className="text-3xl font-bold mb-8">Velín (Admin)</h1>
            
            {/* ... Tvé existující admin věci ... */}

            {/* Nová sekce pro ulovené feedy */}
            <div className="mt-12 bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                <h2 className="text-xl font-bold mb-4 text-slate-800">🎯 Nově ulovené Feedy (Bez duplikátů)</h2>
                
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="p-3 text-sm font-semibold text-slate-600">Doména</th>
                                <th className="p-3 text-sm font-semibold text-slate-600">URL Feedu</th>
                                <th className="p-3 text-sm font-semibold text-slate-600">Typ</th>
                                <th className="p-3 text-sm font-semibold text-slate-600">Uloveno</th>
                            </tr>
                        </thead>
                        <tbody>
                            {feeds.map((feed: any) => (
                                <tr key={feed.id} className="border-b border-slate-100 hover:bg-slate-50">
                                    <td className="p-3 text-sm font-medium">{feed.domain}</td>
                                    <td className="p-3 text-sm text-blue-600">
                                        <a href={feed.feed_url} target="_blank" rel="noreferrer">{feed.feed_url}</a>
                                    </td>
                                    <td className="p-3 text-xs"><span className="bg-slate-200 px-2 py-1 rounded">{feed.content_type}</span></td>
                                    <td className="p-3 text-sm text-slate-500">{new Date(feed.discovered_at).toLocaleDateString('cs-CZ')}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
