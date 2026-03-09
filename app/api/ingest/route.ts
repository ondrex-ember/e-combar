import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

// 1. GET METODA: Golem si žádá o seznam URL k vytěžení
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const apiKey = searchParams.get('apiKey')
  const aggregator = searchParams.get('aggregator')

  if (apiKey !== process.env.API_KEY) {
    return NextResponse.json({ error: 'Unauthorized: Špatný klíč' }, { status: 401 })
  }

  // Golem dostane jen ty datovody, které mají zapnutý auto_sync
  const { data, error } = await supabase
    .from('data_sources')
    .select('*')
    .eq('aggregator_name', aggregator)
    .eq('is_active', true)
    .eq('auto_sync', true)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data || [])
}

// 2. POST METODA: Golem posílá vytěžená data zpět k uložení
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { eshopId, aggregator, url, reviews, apiKey } = body

    // Ochrana brány
    if (apiKey !== process.env.API_KEY) {
      return NextResponse.json({ error: 'Neplatný API klíč' }, { status: 401 })
    }

    if (!eshopId || !aggregator || !reviews || !Array.isArray(reviews)) {
      return NextResponse.json({ error: 'Chybí povinná data nebo jsou ve špatném formátu' }, { status: 400 })
    }

    // Výpočet AI Skóre a analýza plusů/mínusů
    const totalStars = reviews.reduce((sum: any, rev: any) => sum + (rev.rating || 0), 0)
    const aiScore = ((totalStars / reviews.length) * 2).toFixed(1)

    const prosCounter: any = {}; const consCounter: any = {};
    reviews.forEach((rev: any) => {
      const plusy = rev.pros || [];
      const minusy = rev.cons || [];
      plusy.forEach((p: string) => { if(p) prosCounter[p] = (prosCounter[p] || 0) + 1 })
      minusy.forEach((c: string) => { if(c) consCounter[c] = (consCounter[c] || 0) + 1 })
    });

    const topPros = Object.entries(prosCounter).sort((a: any, b: any) => b[1] - a[1]).slice(0, 3).map(i => i[0])
    const topCons = Object.entries(consCounter).sort((a: any, b: any) => b[1] - a[1]).slice(0, 3).map(i => i[0])

    // --- CHYTRÝ UPSERT ---
    // 1. Zjistíme, jestli pro tento e-shop a zdroj už máme záznam
    const { data: existingData } = await supabase
      .from('evaluations')
      .select('id')
      .eq('eshop_id', eshopId)
      .eq('source_name', aggregator)
      .single();

    // 2. Připravíme náklad (včetně čerstvého časového razítka)
    const payload = {
      eshop_id: eshopId,
      score: parseFloat(aiScore),
      top_pros: topPros.length > 0 ? topPros : ['Spokojenost'],
      top_cons: topCons.length > 0 ? topCons : ['Bez negativ'],
      source_name: aggregator,
      source_url: url,
      reviews_count: reviews.length,
      created_at: new Date().toISOString() // Dnešní čas pro frontend!
    };

    let dbError;
    // 3. Uložíme nebo přepíšeme
    if (existingData) {
      const { error } = await supabase.from('evaluations').update(payload).eq('id', existingData.id);
      dbError = error;
    } else {
      const { error } = await supabase.from('evaluations').insert([payload]);
      dbError = error;
    }

    if (dbError) throw dbError;

    return NextResponse.json({ success: true, score: aiScore, count: reviews.length })

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}