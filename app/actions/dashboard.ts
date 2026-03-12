'use server'

// Tady je ten správný import z vašeho projektu!
import { supabase } from '@/lib/supabase'; 

export async function createSharedDashboard(slug: string, filters: any) {
  // 1. Zjistíme, kdo na tlačítko kliknul
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  
  if (userError || !user) {
    return { success: false, error: "Musíte být přihlášeni." };
  }

  // 2. Očištění slugu (malá písmena, bez mezer - nahradíme pomlčkou)
  const safeSlug = slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

  if (safeSlug === 'admin' || safeSlug === 'main') {
    return { success: false, error: "Tento název je rezervovaný systémem." };
  }

  // 3. Zápis do naší nové tabulky
  const { error } = await supabase
    .from('shared_dashboards')
    .insert({
      profile_id: user.id,
      slug: safeSlug,
      config: filters,
      is_published: true
    });

  if (error) {
    // Kód 23505 znamená, že URL (slug) už v databázi existuje
    if (error.code === '23505') {
      return { success: false, error: `Adresa /d/${safeSlug} už je zabraná. Zkuste jinou.` };
    }
    return { success: false, error: error.message };
  }

  return { success: true, slug: safeSlug };
}
