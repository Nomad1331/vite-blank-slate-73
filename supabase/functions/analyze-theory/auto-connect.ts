export async function autoCreateConnections(supabase: any, theoryId: string, entities: string[]) {
  if (entities.length === 0) return;

  // Get all existing theories with their entities
  const { data: allTheories } = await supabase
    .from('theories')
    .select(`
      id,
      theory_entities (
        entities (
          name
        )
      )
    `)
    .neq('id', theoryId);

  if (!allTheories) return;

  // Check for shared entities with each theory
  for (const theory of allTheories) {
    const theoryEntities = theory.theory_entities?.map((te: any) => te.entities?.name).filter(Boolean) || [];
    const sharedEntities = entities.filter(e => theoryEntities.includes(e));

    if (sharedEntities.length > 0) {
      // Calculate connection strength based on shared entities
      const strength = Math.min(sharedEntities.length / Math.max(entities.length, theoryEntities.length), 1);

      // Check if connection already exists
      const { data: existing } = await supabase
        .from('theory_connections')
        .select('id')
        .or(`and(theory_a_id.eq.${theoryId},theory_b_id.eq.${theory.id}),and(theory_a_id.eq.${theory.id},theory_b_id.eq.${theoryId})`)
        .maybeSingle();

      if (!existing) {
        await supabase
          .from('theory_connections')
          .insert({
            theory_a_id: theoryId,
            theory_b_id: theory.id,
            connection_strength: strength,
            connection_reason: `Shared entities: ${sharedEntities.join(', ')}`,
            shared_entities: sharedEntities,
          });
        
        console.log(`Created connection with theory ${theory.id} (strength: ${strength})`);
      }
    }
  }
}
