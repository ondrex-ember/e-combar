import { NextResponse } from 'next/server';
import { fetchHeurekaReviews } from '@/lib/golem/heureka';

export async function POST(request: Request) {
  try {
    // 1. Golem si poslechne, jaký úkol mu dáváte
    const body = await request.json();
    const { xmlUrl } = body;

    if (!xmlUrl) {
      return NextResponse.json({ error: 'Golemovi chybí parametr xmlUrl!' }, { status: 400 });
    }

    console.log(`🤖 Golem startuje... Stahuji: ${xmlUrl}`);

    // 2. Golem vezme nástroj (heureka.ts) a jde těžit
    const reviews = await fetchHeurekaReviews(xmlUrl);

    // Zatím data neukládáme do databáze, jen vám je Golem přinese ukázat, 
    // abyste viděl, že to funguje a jak krásně je přeložil do JSONu!
    
    return NextResponse.json({
      success: true,
      message: `Těžba dokončena! Golem našel ${reviews.length} recenzí.`,
      sampleData: reviews.slice(0, 3), // Ukáže jen první 3, ať neucpeme prohlížeč
      total: reviews.length
    });

  } catch (error: any) {
    console.error("❌ Golem zakopl:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
