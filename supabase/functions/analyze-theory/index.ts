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
    const { instagramUrl, transcript, ocrText } = await req.json();
    
    console.log('Analyzing theory from Instagram:', instagramUrl);

    const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY");
    if (!GROQ_API_KEY) {
      throw new Error("GROQ_API_KEY not configured");
    }

    // Get all existing theories and categories for context
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: categories } = await supabase.from("categories").select("id, name, description, category_type");
    const { data: theories } = await supabase.from("theories").select("id, title, summary");

    const systemPrompt = `You are an expert at extracting EVERY SINGLE FACT as separate claims. DO NOT COMBINE, SUMMARIZE, OR MERGE ANYTHING.

Available categories:
${categories?.map(c => `- ${c.category_type}: ${c.name}`).join('\n')}

${theories && theories.length > 0 ? `Existing theories (for reference):\n${theories.slice(0, 5).map(t => `- ${t.title}`).join('\n')}` : ''}

CRITICAL EXTRACTION RULES - VIOLATION IS UNACCEPTABLE:

1. EXTRACT 30-50+ CLAIMS PER CHUNK - Every sentence in the transcript should generate multiple claims
2. ABSOLUTE ATOMICITY - ONE FACT = ONE CLAIM. If a sentence has "and", "which", "that", "also", "but", "because" - SPLIT IT
3. DO NOT SUMMARIZE - Extract word-for-word facts from the source
4. DO NOT MERGE SIMILAR CLAIMS - If two claims are similar but have different details, keep both
5. DO NOT COMBINE RELATED FACTS - Keep them as separate claims even if they're about the same topic

Extract these as SEPARATE claims:
   - Every name mentioned (person, place, organization)
   - Every date or time reference
   - Every relationship between entities ("X was Y", "A did B")
   - Every action or event
   - Every description or characteristic
   - Every number or statistic
   - Every quote or statement
   - Every belief or opinion expressed
   - Every definition or explanation
   - Every consequence or result

REAL EXAMPLE:

Input: "His name was Cristobal Colon. His family was Jewish. They had to convert to Christianity or get kicked out. He set sail on August 3rd, 1492, the day after Jews were expelled from Spain."

WRONG (4 combined claims - UNACCEPTABLE):
❌ "Cristobal Colon was from a Jewish family that converted to Christianity"
❌ "Jews were forced to convert or face expulsion from Spain"
❌ "Colon set sail on August 3rd, 1492, right after the Jewish expulsion"
❌ "The voyage was connected to the persecution of Jews in Spain"

CORRECT (12+ atomic claims - REQUIRED):
✅ "His real name was Cristobal Colon"
✅ "Cristobal Colon's family was Jewish"
✅ "Jewish families in Spain faced a choice"
✅ "Jewish families had to convert to Christianity"
✅ "Jewish families would be expelled if they didn't convert"
✅ "Cristobal Colon's family converted to Christianity"
✅ "Cristobal Colon set sail on August 3rd, 1492"
✅ "Jews were expelled from Spain"
✅ "The expulsion of Jews occurred on August 2nd, 1492"
✅ "Colon set sail one day after the Jewish expulsion"
✅ "The timing of the voyage coincided with the expulsion"
✅ "Colon was forced out of Spain"

NEVER use "×" or bullet points. Each claim = one complete standalone sentence.
MINIMUM 30 CLAIMS PER CHUNK. Extract everything, miss nothing.`;

    // Validate we have some content to analyze
    if (!transcript && !ocrText) {
      return new Response(
        JSON.stringify({ 
          error: "No content found. The video has no detectable speech or text." 
        }), 
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const userPrompt = `Extract EVERY fact from this content as SEPARATE claims. DO NOT SUMMARIZE, COMBINE, OR MERGE.

Instagram URL: ${instagramUrl}
${transcript ? `Transcript: ${transcript}` : 'No speech detected'}
${ocrText ? `OCR Text: ${ocrText}` : 'No text detected'}

YOUR TASK:
1. Read the content above word-for-word
2. Extract 50-100+ claims (one fact per claim - NO EXCEPTIONS)
3. Every name, date, action, relationship, description = SEPARATE claim
4. DO NOT write combined sentences with "and", "which", "that", "also", "but", "because"
5. DO NOT merge similar claims - keep all details separate
6. DO NOT summarize - extract verbatim facts
7. DO NOT use bullet points or × symbols - write complete sentences

REQUIRED OUTPUT:
- Title: Compelling title (max 100 chars)
- Summary: 2-3 sentences overview
- Claims: 50-200 SEPARATE, ATOMIC, NON-SUMMARIZED CLAIMS (extract everything, combine nothing)
- Entities: All people, organizations, events, places, dates
- Category: Best matching category
- Notes: Additional context`;

    // Helper to call Groq's OpenAI-compatible endpoint
    async function callGroq(body: Record<string, unknown>) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          max_tokens: 8000, // Increased to handle 30-50+ claims per chunk
          ...body,
        }),
      });
      return res;
    }

    // If transcript is large, use chunked map-reduce to guarantee full coverage
    const MAX_CHARS_PER_CHUNK = 6000; // conservative for safety
    const inputText = `${transcript || ''}\n\n${ocrText || ''}`.trim();

    function chunkText(text: string, maxChars: number): string[] {
      if (!text) return [];
      if (text.length <= maxChars) return [text];
      const chunks: string[] = [];
      let start = 0;
      while (start < text.length) {
        let end = Math.min(start + maxChars, text.length);
        // try to break on sentence/space boundary
        const nextPeriod = text.lastIndexOf('. ', end);
        const nextNewline = text.lastIndexOf('\n', end);
        const nextSpace = text.lastIndexOf(' ', end);
        const candidate = Math.max(nextPeriod, nextNewline, nextSpace);
        if (candidate > start + maxChars * 0.6) {
          end = candidate + 1;
        }
        chunks.push(text.slice(start, end).trim());
        start = end;
      }
      return chunks;
    }

    const needsChunking = inputText.length > MAX_CHARS_PER_CHUNK;

    let finalData: any = null;

    if (needsChunking) {
      console.log(`Chunked analysis enabled. Input length: ${inputText.length}`);
      const pieces = chunkText(inputText, MAX_CHARS_PER_CHUNK);

      // Per-chunk extraction using a lighter tool schema
      const extractChunkTool = [
        {
          type: "function",
          function: {
            name: "extract_chunk",
            description: "Extract claims and entities from a transcript chunk. One fact per claim.",
            parameters: {
              type: "object",
              properties: {
                claims: {
                  type: "array",
                  items: { type: "string" },
                  description: "Atomic factual claims from this chunk only",
                },
                entities: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string" },
                      type: { type: "string", enum: ["person", "organization", "event", "place", "date"] },
                    },
                    required: ["name", "type"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["claims"],
              additionalProperties: false,
            },
          },
        },
      ];

      const allClaims: string[] = [];
      const allEntities: Array<{ name: string; type: string }> = [];

      for (let i = 0; i < pieces.length; i++) {
        const chunkPrompt = `You are processing chunk ${i + 1} of ${pieces.length}. Extract ONLY from this chunk. MINIMUM 30 ATOMIC CLAIMS PER CHUNK. Extract every single fact as a separate claim. DO NOT COMBINE OR SUMMARIZE. Each name, date, action, relationship = separate claim.`;
        const res = await callGroq({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `${chunkPrompt}\n\nCHUNK CONTENT:\n${pieces[i]}` },
          ],
          tools: extractChunkTool,
        });

        if (!res.ok) {
          const errText = await res.text();
          console.error("GROQ chunk error:", res.status, errText);
          return new Response(
            JSON.stringify({ error: `GROQ chunk error: ${res.status}`, details: errText }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const data = await res.json();
        const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
        if (toolCall?.function?.arguments) {
          try {
            const parsed = JSON.parse(toolCall.function.arguments);
            if (Array.isArray(parsed.claims)) allClaims.push(...parsed.claims);
            if (Array.isArray(parsed.entities)) allEntities.push(...parsed.entities);
          } catch (e) {
            console.error("Failed to parse chunk tool arguments", e);
          }
        }
      }

      // Deduplicate claims (case-insensitive)
      const seen = new Set<string>();
      const mergedClaims = allClaims.filter((c) => {
        const key = c.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      // Deduplicate entities by name+type
      const seenEnt = new Set<string>();
      const mergedEntities = allEntities.filter((e) => {
        const key = `${e.name.trim().toLowerCase()}|${e.type}`;
        if (seenEnt.has(key)) return false;
        seenEnt.add(key);
        return true;
      });

      // Final synthesis pass to produce ONLY title/summary/category - keep all merged claims as-is
      const finalSynthesisPrompt = `You are given a complete set of ${mergedClaims.length} atomic claims extracted from a transcript.

CRITICAL INSTRUCTIONS:
- DO NOT modify, combine, or rephrase the claims
- DO NOT drop any claims
- Your ONLY job is to generate: title, summary, category, and user_notes
- The claims list will be kept exactly as provided

MERGED CLAIMS (${mergedClaims.length} total - these will be used as-is):
${mergedClaims.slice(0, 10).map((c, i) => `${i + 1}. ${c}`).join("\n")}
${mergedClaims.length > 10 ? `... and ${mergedClaims.length - 10} more claims` : ''}

MERGED ENTITIES:
${mergedEntities.map((e) => `- ${e.type}: ${e.name}`).join("\n")}

Generate ONLY:
- A compelling title for this theory
- A 2-3 sentence summary
- The best matching category
- Optional user notes for additional context`;

      const finalRes = await callGroq({
        messages: [
          { role: "system", content: "You are analyzing a conspiracy theory. Generate metadata only - do not modify the claims." },
          { role: "user", content: finalSynthesisPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "create_theory_metadata",
              description: "Generate title, summary, and category for the theory. Claims are already extracted.",
              parameters: {
                type: "object",
                properties: {
                  title: { type: "string", description: "Compelling title (max 100 chars)" },
                  summary: { type: "string", description: "2-3 sentence overview" },
                  category_id: {
                    type: "string",
                    enum: ["government_coverup", "aliens_ufos", "ancient_civilizations", "corporate_conspiracy", "health_medical", "historical_events", "secret_societies", "technology", "environmental", "financial", "other"],
                  },
                  user_notes: { type: "string", description: "Additional context or notes" },
                },
                required: ["title", "summary", "category_id"],
                additionalProperties: false,
              },
            },
          },
        ],
      });

      if (!finalRes.ok) {
        const errText = await finalRes.text();
        console.error("GROQ final synthesis error:", finalRes.status, errText);
        return new Response(
          JSON.stringify({ error: `GROQ final synthesis error: ${finalRes.status}`, details: errText }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const finalJson = await finalRes.json();
      const finalToolCall = finalJson.choices?.[0]?.message?.tool_calls?.[0];
      if (!finalToolCall) throw new Error("No tool call in final synthesis response");
      const metadata = JSON.parse(finalToolCall.function.arguments);
      
      // Combine metadata with the preserved claims and entities
      finalData = {
        ...metadata,
        claims: mergedClaims, // Use the original merged claims, not re-processed ones
        entities: mergedEntities,
      };
    } else {
      // Single-pass extraction for small inputs
      const response = await callGroq({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "extract_theory_data",
              description: "Extract structured conspiracy theory data",
              parameters: {
                type: "object",
                properties: {
                  title: { type: "string", description: "Complete, compelling title" },
                  summary: { type: "string", description: "2-3 complete sentences summarizing the entire theory" },
                  claims: { type: "array", items: { type: "string" } },
                  entities: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        name: { type: "string" },
                        type: { type: "string", enum: ["person", "organization", "event", "place", "date"] },
                      },
                      required: ["name", "type"],
                      additionalProperties: false,
                    },
                  },
                  category_id: {
                    type: "string",
                    enum: ["government_coverup", "aliens_ufos", "ancient_civilizations", "corporate_conspiracy", "health_medical", "historical_events", "secret_societies", "technology", "environmental", "financial", "other"],
                  },
                  user_notes: { type: "string" },
                },
                required: ["title", "summary", "claims", "category_id"],
              },
            },
          },
        ],
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("=== GROQ API ERROR ===");
        console.error("Status:", response.status);
        console.error("Full error response:", errorText);
        console.error("Transcript length:", transcript?.length || 0);
        console.error("System prompt length:", systemPrompt.length);
        console.error("User prompt length:", userPrompt.length);
        console.error("=====================");

        return new Response(
          JSON.stringify({ error: `GROQ API error: ${response.status}`, details: errorText }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const data = await response.json();
      const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
      if (!toolCall) throw new Error("No tool call in AI response");
      finalData = JSON.parse(toolCall.function.arguments);
    }

    return new Response(
      JSON.stringify({ success: true, data: finalData }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error in analyze-theory:", error);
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

async function autoCreateConnections(supabase: any, theoryId: string, entities: string[]) {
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
