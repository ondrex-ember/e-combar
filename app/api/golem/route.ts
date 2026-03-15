// app/api/golem/route.ts
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { fetchHeurekaReviews } from '@/lib/golem/heureka';
import { evaluateReviewsWithoutAI } from '@/lib/golem/evaluator';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { eshop_id } = body;

    if (!eshop_id) return NextResponse.json({ error: 'Chybí eshop_id' }, { status: 400 });

    // 1. Najdeme e-shop v databázi a zjistíme instrukce
    const { data: eshop, error: eshopError } = await supabase.from('eshops').select('*').eq('id', eshop_id).single();
    if (eshopError || !eshop) return NextResponse.json({ error: 'E-shop nenalezen' }, { status: 404 });
    if (eshop.sync_method !== 'XML_FEED' || !eshop.source_url) {
      return NextResponse.json({ error: 'Tento e-shop nemá nastavený XML_FEED a URL.' }, { status: 400 });
    }

    console.log(`🤖 Golem startuje těžbu pro: ${eshop.name}`);

    // 2. Stáhneme recenze
    const rawReviews = await fetchHeurekaReviews(eshop.source_url);
    if (rawReviews.length === 0) return NextResponse.json({ error: 'Žádné recenze ke stažení.' }, { status: 400 });

    // 3. Uložíme je do našeho nového skladu (Surové recenze)
    // Díky "onConflict" databáze ignoruje ty, které už tam jsou!
    const dbPayload = rawReviews.map(r => ({
      eshop_id: eshop.id,
      original_id: r.original_id,
      author: r.author,
      rating: r.rating,
      pros: r.pros,
      cons: r.cons,
      summary: r.text,
      review_date: r.date
    }));

    const { error: insertError } = await supabase.from('raw_reviews').upsert(dbPayload, { onConflict: 'eshop_id, original_id', ignoreDuplicates: true });
    if (insertError) console.error("Chyba při ukládání surových dat:", insertError);

    // 4. Matematicky vyhodnotíme Skóre a texty (bez AI)
    const evaluation = evaluateReviewsWithoutAI(rawReviews);

    // 5. Uložíme finální výsledek do tabulky Evaluations (pro Dashboardy)
    // Předpokládáme zdroj 'Heureka' (podle toho, jak to máte v DB aggregators)
    const { error: evalError } = await supabase.from('evaluations').upsert({
      eshop_id: eshop.id,
      source_name: 'Heureka XML', 
      score: evaluation.score,
      top_pros: evaluation.top_pros,
      top_cons: evaluation.top_cons,
      reviews_count: evaluation.reviews_count,
      created_at: new Date().toISOString()
    }, { onConflict: 'eshop_id, source_name' });

    if (evalError) throw evalError;

    return NextResponse.json({
      success: true,
      message: `Těžba a analýza úspěšná! Načteno ${evaluation.reviews_count} recenzí. Výsledné skóre: ${evaluation.score}.`
    });

  } catch (error: any) {
    console.error("❌ Golem Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
