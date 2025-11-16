import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { theoryId, entities } = await req.json();
    
    if (!theoryId || !entities || !Array.isArray(entities)) {
      return new Response(
        JSON.stringify({ error: "Invalid parameters" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    console.log(`Creating auto-connections for theory ${theoryId} with ${entities.length} entities`);
    
    if (entities.length === 0) {
      return new Response(
        JSON.stringify({ success: true, connectionsCreated: 0 }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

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

    if (!allTheories) {
      return new Response(
        JSON.stringify({ success: true, connectionsCreated: 0 }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let connectionsCreated = 0;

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
          const { error: insertError } = await supabase
            .from('theory_connections')
            .insert({
              theory_a_id: theoryId,
              theory_b_id: theory.id,
              connection_strength: strength,
              connection_reason: `Shared entities: ${sharedEntities.join(', ')}`,
              shared_entities: sharedEntities,
            });
          
          if (!insertError) {
            connectionsCreated++;
            console.log(`Created connection with theory ${theory.id} (strength: ${strength})`);
          } else {
            console.error(`Failed to create connection with theory ${theory.id}:`, insertError);
          }
        }
      }
    }

    console.log(`Auto-connection complete: ${connectionsCreated} connections created`);

    return new Response(
      JSON.stringify({ success: true, connectionsCreated }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error in create-auto-connections:", error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : "Unknown error occurred" 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  }
});
