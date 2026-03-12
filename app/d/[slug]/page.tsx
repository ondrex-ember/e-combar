import { supabase } from '@/lib/supabase';
import { notFound } from 'next/navigation';

export default async function SharedDashboardPage({ params }: { params: { slug: string } }) {
  const { slug } = await params;

  // 1. Přečteme konfiguraci z databáze (anonymně, RLS to pustí)
  const { data: dashboard, error } = await supabase
    .from('shared_dashboards')
    .select('*')
    .eq('slug', slug)
    .eq('is_published', true)
    .single();

  if (error || !dashboard) {
    notFound(); // Pokud neexistuje nebo je skrytý, vyhodí 404
  }

  // 2. UI pro zobrazení
  return (
    <main className="min-h-screen bg-slate-950 text-slate-200 p-8 flex flex-col items-center">
      <div className="max-w-4xl w-full">
        <header className="mb-8 border-b border-slate-800 pb-4 text-center">
          <h1 className="text-4xl font-extrabold text-indigo-400">📊 AI Barometr</h1>
          <p className="text-slate-400 mt-2">
            Přístupový kód reportu: <span className="text-white font-bold">{dashboard.slug}</span>
          </p>
        </header>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center shadow-2xl">
          <h2 className="text-2xl text-emerald-400 font-bold mb-4">✅ Potrubí je napojeno!</h2>
          <p className="text-slate-400 mb-6">
            Z databáze jsme úspěšně načetli uložené filtry (JSON config) pro tento dashboard:
          </p>
          
          <pre className="bg-slate-950 p-6 rounded-xl text-left text-sm text-amber-300 inline-block border border-slate-800 overflow-auto">
            {JSON.stringify(dashboard.config, null, 2)}
          </pre>

          <p className="mt-8 text-sm text-slate-600">
            (Sem v dalším kroku vložíme samotný graf/výpočet podle těchto uložených filtrů.)
          </p>
        </div>
      </div>
    </main>
  );
}
