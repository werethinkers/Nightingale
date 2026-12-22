# Nightingale Studio design review

These are browser screenshots from a local production build. The guided example uses Bengaluru defaults. The comparison, elevation and rooms use the separate Indore example below. These screenshots predate the AI-only empty-plot flow; the old local tools remain for other project types. No reference photographs or AI-generated images were substituted for app output.

## 1. Capture the brief

Open Studio → New → Guided setup. Start with a daily routine and one thing that must work. Use the section links or the question selector to correct a detail without starting over. The sketch is provisional. On review, check each default against the family’s actual answers. Editing a field records that it was touched, not that it was independently verified.

| Ask | Record before choosing a plan |
| --- | --- |
| Which edge faces the road? | Frontage × depth and units, city, north, road width, open sides, neighbouring walls and known setbacks |
| Who lives here now and in five years? | People, sleeping groups, accessible entrance, ground-floor bedroom and toilet, future lift or rental floor |
| How does a typical day work? | Guests, cooking, dining seats, prayer, work calls, laundry, parking, daylight, noise and privacy |
| What cannot change? | Floor assignments, exact counts, exclusions, required clearances and existing furniture dimensions |
| Where can we compromise? | Rank three priorities. Choose materials, upkeep and climate preferences. Separate total construction budget from finishes and furnishings. |

Put critical constraints in the structured fields whenever available. Free text adds context. It cannot enforce every requirement in the local solver. Keep unknown site and regulatory details on a list for the architect.

![Guided setup](setup.jpg)
![Review before generating](review.jpg)
[Phone setup](nmobilesetup.jpg) · [Phone review](nmobilereview.jpg)

## 2. Compare the plans

Try this in the text entry flow.

> Indore, 30 by 50 feet, east road. G+1, 3 bedrooms. Mummy Papa ground pe. No lift. Puja, utility, one car. Budget 85 lakh.

Optionally sign in and choose **Review with Gemini**. Resolve the questions yourself. Check that G+1 means two floors, parents sleep downstairs, and no lift was added. Confirm what the ₹85 lakh covers. Check the reference city on any estimate.

For a new empty plot, select **Generate 4 designs**. A signed-in session sends four parallel structured requests to the existing ng-design-ai Edge Function, pinned to gemini-3.5-flash-lite. The full reviewed project JSON (with contact details in notes redacted) is supplied to each concept, with distinct daylight, space, privacy and indoor–outdoor strategies. No local layout or facade is substituted. Each invalid geometry gets two attempts to repair it, with precise errors and the previous JSON. Failed slots remain visible and individually retryable. Other creation modes retain their previous local comparison.

Compare both floors. Trace the visitor route to a toilet, groceries to kitchen, bedrooms to bathrooms, stair alignment and actual window access. Check fit-out cost and unresolved warnings. Choose **Build this design** after reviewing the four slots and trade-offs. Floor drawings and four elevation views are drawn from the validated geometry; image prompts are retained with the chosen design but no separate image service is called. Smaller dimensions, relationships, daylight and local standards remain advisory. These are architectural concepts, not construction approval.

![Alternative layouts](more.jpg)
![Plan in the editor](flat.jpg)

## 3. Existing non-empty-plot workflows: get one additional Gemini layout

Choose **Gemini alternative** after reviewing the brief. The request includes structured requirements, edited field names, notes and up to three prior layout summaries. Avoid personal identifiers in notes. The prompt asks for an internal comparison of three approaches and a single structured answer. The app cannot verify the model’s internal comparison. It rebuilds the returned grid, checks programme coverage and report issues, and withholds duplicate or unsuitable proposals. The user chooses the winner.

### Service configuration

1. In the intended Supabase project, set the Edge Function secret `GEMINI_API_KEY`. The service also accepts numbered keys `GEMINI_API_KEY_1` through `_10` and the existing active key table. Keep keys out of client environment variables and source control.
2. Verify the intended schema has `ng_ai_calls`. Set `NG_AI_DAILY_LIMIT` to match the pilot budget. The existing counter depends on the log table and is not a billing ceiling. Set provider quotas as well.
3. Deploy the updated function (required for the new `house_concept` task): `supabase functions deploy ng-design-ai --project-ref <project-ref>` from the repository with the correct account. Release the web build against the same project. A branch push alone does not configure secrets.
4. In a signed-in test session, request one short review and inspect the model, attempts, tokens and status in the call log. Then request one layout and compare its room counts with the brief. Check provider billing before increasing the limit.

Economy starts with the lowest combined input and output rate in the configured fast catalogue. Verify rates and availability for your project. There is no premium escalation for a fast request. Brief review is capped at 1,200 output tokens and layout at 12,000. Explicit model, credential or format rejections can trigger fallback within six attempts and a 90-second generation window. Quota errors, uncertain transport failures, server errors and unusable completed answers stop automatic retries. A manual retry may incur a new charge.

## 4. Inspect the chosen home

Try front elevation, angled and straight views, then change the time of day. Check window and entrance placement against the plan. Use **Interiors** to change the selected room, inspect fixed furniture and compare lighting. In **Walk**, select a room or start the tour. Confirm the paths physically work before ordering furniture.

![Evening elevation](elev.jpg)
![Room controls and furniture](interior.jpg)
![Living room in daylight](living.jpg)
![Dining area](dining.jpg)

The real-time Three.js views reuse geometry and procedural details. They avoid a paid image call per view. Treat materials, vegetation, lighting, street context and estimated costs as illustrative. Get site measurements, code, structural and accessibility checks locally before construction.
