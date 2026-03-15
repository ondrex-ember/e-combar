// app/api/golem/route.ts
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { fetchHeurekaReviews } from '@/lib/golem/heureka';
import { fetchTrustedShopsReviews } from '@/lib/golem/trustedshops'; 
import { evaluateReviewsWithoutAI } from '@/lib/golem/evaluator';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { eshop_id, aggregator } = body;

    if (!eshop_id || !aggregator) {
      return NextResponse.json({ error: 'Chybí eshop_id nebo zvolený agregátor.' }, { status: 400 });
    }

    const { data: eshop, error: eshopError } = await supabase.from('eshops').select('*').eq('id', eshop_id).single();
    if (eshopError || !eshop) return NextResponse.json({ error: 'E-shop nenalezen' }, { status: 404 });

    // --- VĚTEV 1: HEUREKA ---
    if (aggregator === 'Heureka') {
      if (!eshop.source_url) return NextResponse.json({ error: 'E-shop nemá vyplněnou Heureka XML URL.' }, { status: 400 });
      
      console.log(`🤖 Golem stahuje Heureku pro: ${eshop.name}`);
      const rawReviewsH = await fetchHeurekaReviews(eshop.source_url);
      
      if (rawReviewsH.length === 0) return NextResponse.json({ error: 'Heureka XML neobsahuje žádné recenze.' }, { status: 400 });

      // ZDE JE OPRAVA (přidáno (r: any))
      const dbPayload = rawReviewsH.map((r: any) => ({
        eshop_id: eshop.id, original_id: r.original_id, author: r.author, rating: r.rating,
        pros: r.pros, cons: r.cons, summary: r.text || r.summary || '', review_date: r.date
      }));
      await supabase.from('raw_reviews').upsert(dbPayload, { onConflict: 'eshop_id, original_id', ignoreDuplicates: true });
      
      const evaluation = evaluateReviewsWithoutAI(rawReviewsH);
      await supabase.from('evaluations').upsert({
        eshop_id: eshop.id, source_name: 'HEUREKA (XML)', score: evaluation.score,
        top_pros: evaluation.top_pros, top_cons: evaluation.top_cons,
        reviews_count: evaluation.reviews_count, created_at: new Date().toISOString()
      }, { onConflict: 'eshop_id, source_name' });
      
      return NextResponse.json({ success: true, message: `✅ Těžba Heureka úspěšná! Načteno ${evaluation.reviews_count} recenzí. Výsledné skóre: ${evaluation.score}.` });
    }

    // --- VĚTEV 2: TRUSTED SHOPS ---
    else if (aggregator === 'Trusted Shops') {
      if (!eshop.ts_id) return NextResponse.json({ error: 'E-shop nemá vyplněné Trusted Shops ID.' }, { status: 400 });
      
      console.log(`🤖 Golem stahuje Trusted Shops pro: ${eshop.name}`);
      const rawReviewsTS = await fetchTrustedShopsReviews(eshop.ts_id);
      
      if (rawReviewsTS.length === 0) return NextResponse.json({ error: 'Trusted Shops API nevrátilo žádné recenze.' }, { status: 400 });

      // ZDE JE OPRAVA (přidáno (r: any))
      const dbPayload = rawReviewsTS.map((r: any) => ({
        eshop_id: eshop.id, original_id: r.original_id, author: r.author, rating: r.rating,
        pros: r.pros, cons: r.cons, summary: r.text || r.summary || '', review_date: r.date
      }));
      await supabase.from('raw_reviews').upsert(dbPayload, { onConflict: 'eshop_id, original_id', ignoreDuplicates: true });
      
      const evaluation = evaluateReviewsWithoutAI(rawReviewsTS);
      await supabase.from('evaluations').upsert({
        eshop_id: eshop.id, source_name: 'TRUSTED SHOPS (API)', 
        score: evaluation.score, top_pros: evaluation.top_pros, top_cons: evaluation.top_cons,
        reviews_count: evaluation.reviews_count, created_at: new Date().toISOString()
      }, { onConflict: 'eshop_id, source_name' });

      return NextResponse.json({ success: true, message: `✅ Těžba Trusted Shops úspěšná! Načteno ${evaluation.reviews_count} recenzí. Výsledné skóre: ${evaluation.score}.` });
    }
    
    // --- VĚTEV OSTATNÍ ---
    else {
      return NextResponse.json({ error: `Agregátor ${aggregator} zatím nemá naprogramovaný API můstek.` }, { status: 400 });
    }

  } catch (error: any) {
    console.error("❌ Golem Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
