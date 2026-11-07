-- RMG on Supabase, part 1 (Foundation): the demo restaurant, Habesha Kitchen.
-- The same restaurant as the in-browser demo (rmg-frontend/src/lib/data.js): its floor, menu,
-- ingredients and starting stock, and the eight demo staff, all with the password demo1234.
-- Safe to run again: nothing that already exists is changed.
-- The dish, ingredient and stock blocks are generated from data.js (seedMenu(), ingredients,
-- initialStock); dish prices are santim, option and extra prices inside the JSON stay in birr.

-- The branch
insert into public.branches (key, name, settings, listed, area, cuisine, address, lat, lng, seller_name)
values (
  'habesha-kitchen',
  '{"en": "Habesha Kitchen (demo)", "am": "ሐበሻ ኪችን (ማሳያ)"}',
  public.gebeta_default_settings(),
  true,
  '{"en": "Bole, Addis Ababa", "am": "ቦሌ፣ አዲስ አበባ"}',
  '{"en": "Ethiopian · Traditional", "am": "ኢትዮጵያዊ · ባህላዊ"}',
  'Bole Road, Addis Ababa',
  8.9953, 38.7892,
  'Habesha Kitchen (demo)'
)
on conflict (key) do nothing;

-- Areas (built-in names, so the app translates them) and the eight tables
insert into public.areas (branch_id, key, name, sequence)
select b.id, v.key, null, v.sequence from public.branches b, (values ('hall', 1), ('terrace', 2)) as v(key, sequence)
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

insert into public.tables (branch_id, area_id, key, name, seats, shape, sequence)
select b.id, a.id, v.key, v.name, v.seats, v.shape, v.sequence
from public.branches b
join (values
  ('hall', 't1', '1', 2, 'round', 1),
  ('hall', 't2', '2', 4, 'square', 2),
  ('hall', 't3', '3', 4, 'square', 3),
  ('hall', 't4', '4', 6, 'long', 4),
  ('hall', 't5', '5', 2, 'round', 5),
  ('hall', 't6', '6', 4, 'square', 6),
  ('terrace', 't7', '7', 4, 'round', 7),
  ('terrace', 't8', '8', 2, 'round', 8)
) as v(area, key, name, seats, shape, sequence) on true
join public.areas a on a.branch_id = b.id and a.key = v.area
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

-- Menu categories, kitchen stations and payment services (Odoo's starting set)
insert into public.categories (branch_id, key, name, drink, sequence)
select b.id, v.key, v.name::jsonb, v.drink, v.sequence from public.branches b, (values
  ('mains', '{"en": "Mains", "am": "ዋና ምግቦች"}', false, 1),
  ('fasting', '{"en": "Fasting", "am": "የጾም"}', false, 2),
  ('combos', '{"en": "Combos", "am": "ጥምር"}', false, 3),
  ('international', '{"en": "International", "am": "ዓለም አቀፍ"}', false, 4),
  ('drinks', '{"en": "Drinks", "am": "መጠጦች"}', true, 5)
) as v(key, name, drink, sequence)
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

insert into public.stations (branch_id, key, name, sequence)
select b.id, v.key, v.name::jsonb, v.sequence from public.branches b, (values
  ('hot', '{"en": "Hot kitchen", "am": "ትኩስ ወጥ ቤት"}', 1),
  ('fasting', '{"en": "Fasting dishes", "am": "የጾም ምግቦች"}', 2),
  ('drinks', '{"en": "Coffee & drinks", "am": "ቡና እና መጠጦች"}', 3)
) as v(key, name, sequence)
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

insert into public.station_categories (branch_id, station_id, category_id)
select b.id, s.id, c.id
from public.branches b
join (values ('hot', 'mains'), ('hot', 'combos'), ('hot', 'international'), ('fasting', 'fasting'), ('drinks', 'drinks')) as v(station, category) on true
join public.stations s on s.branch_id = b.id and s.key = v.station
join public.categories c on c.branch_id = b.id and c.key = v.category
where b.key = 'habesha-kitchen'
on conflict do nothing;

insert into public.payment_providers (branch_id, key, name, account, sequence)
select b.id, v.key, v.name, '', v.sequence from public.branches b, (values
  ('telebirr', 'telebirr', 1),
  ('cbebirr', 'CBE Birr', 2),
  ('bank', 'Bank transfer', 3)
) as v(key, name, sequence)
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

-- Dishes (generated from rmg-frontend/src/lib/data.js seedMenu())
insert into public.dishes (branch_id, key, name, description, story, price, category, available, options, upgrades, recipe, art, photo, gallery, sequence)
select b.id, v.key, v.name::jsonb, v.description::jsonb, v.story::jsonb, v.price, v.category, v.available, v.options::jsonb, v.upgrades::jsonb, v.recipe::jsonb, v.art, v.photo, v.gallery::jsonb, v.sequence
from public.branches b, (values
  ('doro-wat', $j${"en":"Doro Wat","am":"ዶሮ ወጥ"}$j$, $j${"en":"Slow-cooked chicken in berbere sauce with a boiled egg, served on injera.","am":"በበርበሬ የበሰለ ዶሮ ከእንቁላል ጋር፣ በእንጀራ።"}$j$, $j${"en":"Doro wat is a deeply seasoned chicken stew whose flavour develops as it cooks gently in berbere. The spice blend gives the sauce its warmth, colour and layered aroma; the chicken slowly takes on that flavour as it softens. A boiled egg is commonly added near the end so it warms in the sauce without falling apart. It is served over or alongside injera, whose soft, tangy surface is used to scoop up both the chicken and the rich sauce. In Ethiopia, doro wat is widely associated with shared meals, celebrations and hospitality, though recipes and spice levels differ between households. This plate follows that familiar combination of chicken, berbere, egg and injera.","am":"ዶሮ ወጥ በበርበሬ ተቀምሞ ቀስ ብሎ የሚበስል ጥልቅ ጣዕም ያለው የዶሮ ወጥ ነው። ቅመሙ ለሶሱ ሙቀት፣ ቀለምና የተደራረበ መዓዛ ይሰጠዋል፤ ዶሮውም እየለሰለሰ ጣዕሙን ይይዛል። የተቀቀለ እንቁላል ብዙ ጊዜ በመጨረሻ ይጨመራል፣ በሶሱ ውስጥ እንዲሞቅ እንጂ እንዳይፈርስ። ከእንጀራ ጋር ይቀርባል፤ እንጀራውም ዶሮውንና ጠጋ ያለውን ሶስ ለመውሰድ ይረዳል። በኢትዮጵያ ዶሮ ወጥ ከጋራ ምግብ፣ ከበዓልና ከእንግዳ ተቀባይነት ጋር ይያያዛል፤ የቤት አሰራርና የቅመም መጠን ግን ይለያያሉ። ይህ ምግብ ዶሮን፣ በርበሬን፣ እንቁላልንና እንጀራን የሚያጣምረውን የታወቀ አቀራረብ ይከተላል።"}$j$, 45000, 'mains', true, null, $j$[{"id":"extra-injera","name":{"en":"Extra injera","am":"ተጨማሪ እንጀራ"},"price":30,"ing":"injera"},{"id":"extra-egg","name":{"en":"Extra egg","am":"ተጨማሪ እንቁላል"},"price":25,"ing":"egg"}]$j$, $j$[{"ing":"chicken"},{"ing":"berbere"},{"ing":"injera"},{"ing":"egg","optional":true},{"ing":"onion","optional":true},{"ing":"garlic","optional":true},{"ing":"ginger","optional":true},{"ing":"niter-kibbeh","optional":true},{"ing":"ayib","optional":true}]$j$, 'doro', 'https://images.unsplash.com/photo-1577223220266-f3edaed48f68?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1639664342827-2d68822c55c9?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1763951719324-d1ff7eff0f7b?w=640&q=70&auto=format&fit=crop"]$j$, 1),
  ('special-tibs', $j${"en":"Special Tibs","am":"ስፔሻል ጥብስ"}$j$, $j${"en":"Pan-fried beef with onion, rosemary and green pepper.","am":"በሽንኩርት፣ በሮዝመሪ እና በቃሪያ የተጠበሰ የበሬ ሥጋ።"}$j$, $j${"en":"Tibs is made by cutting beef into pieces and cooking it in a hot pan so the outside browns while the centre stays tender. Onion softens in the pan and adds sweetness; rosemary and green pepper bring a fresh, fragrant contrast. The order and timing of the ingredients affect whether the finished dish is juicy or more deeply seared, and kitchens often adjust the heat to suit their guests. Tibs is part of a broad Ethiopian tradition of serving seasoned meat, with different cuts, spices and accompaniments used from place to place. It is often eaten with injera or bread, which also helps gather the pan juices. This menu’s version highlights beef, onion, rosemary and green pepper, with a choice of spice level.","am":"ጥብስ የበሬ ሥጋን ቁርጥራጭ አድርጎ በሙቅ ድስት በማብሰል ይዘጋጃል፤ ውጫዊው ክፍል ሲጠበስ ውስጡ ለስላሳ ይቆያል። ሽንኩርት በድስቱ ውስጥ ለስላሳ ሆኖ ጣፋጭነት ይጨምራል፤ ሮዝመሪና ቃሪያ ደግሞ ትኩስ መዓዛና የተለየ ጣዕም ያመጣሉ። ንጥረ ነገሮቹ የሚጨመሩበት ቅደም ተከተልና ጊዜ ምግቡ ጭማቂ እንዲኖረው ወይም በጥልቀት እንዲጠበስ ይወስናሉ፤ የቅመሙም መጠን እንደ ኩሽናው ይለያያል። ጥብስ በኢትዮጵያ የተቀመመ ሥጋን የማቅረብ ሰፊ ልማድ አካል ነው፤ የሥጋ ክፍሉ፣ ቅመሙና አብሮ የሚቀርበው ነገር ከቦታ ወደ ቦታ ይለያያሉ። ብዙ ጊዜ ከእንጀራ ወይም ከዳቦ ጋር ይበላል፤ እነዚህም የድስቱን ጭማቂ ለመውሰድ ይረዳሉ። የዚህ ምናሌ አቀራረብ የበሬ ሥጋን፣ ሽንኩርትን፣ ሮዝመሪንና ቃሪያን ያጣምራል፤ የቅመም መጠንም ይመረጣል።"}$j$, 52000, 'mains', true, $j${"label":{"en":"How spicy?","am":"ምን ያህል ቅመም?"},"choices":[{"id":"mild","name":{"en":"Mild","am":"ቀላል"},"price":0,"dish":null},{"id":"medium","name":{"en":"Medium","am":"መካከለኛ"},"price":0,"dish":null},{"id":"hot","name":{"en":"Hot","am":"ሀይለኛ"},"price":0,"dish":null}]}$j$, $j$[{"id":"awaze","name":{"en":"Side of awaze","am":"አዋዜ"},"price":20,"ing":"awaze"}]$j$, $j$[{"ing":"beef"},{"ing":"injera"},{"ing":"onion","optional":true},{"ing":"rosemary","optional":true},{"ing":"green-pepper","optional":true},{"ing":"garlic","optional":true},{"ing":"chili","optional":true},{"ing":"awaze","optional":true},{"ing":"niter-kibbeh","optional":true}]$j$, 'tibs', 'https://images.unsplash.com/photo-1771285119318-b342c3ecc51c?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1639664342827-2d68822c55c9?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1765338915553-6e02fe63ff4f?w=640&q=70&auto=format&fit=crop"]$j$, 2),
  ('kitfo', $j${"en":"Kitfo","am":"ክትፎ"}$j$, $j${"en":"Minced beef with mitmita and niter kibbeh, with ayib and gomen.","am":"በሚጥሚጣ እና በንጥር ቅቤ የተዘጋጀ ክትፎ፣ ከአይብ እና ጎመን ጋር።"}$j$, $j${"en":"Kitfo is a finely minced beef dish strongly associated with Gurage food traditions in southern Ethiopia. The meat is seasoned with mitmita, a vivid and often hot spice blend, and niter kibbeh, clarified butter infused with aromatics. The careful mincing helps the seasoning coat the beef evenly, while the butter adds fragrance and richness. Kitfo is traditionally served as tere (raw) or leb-leb (lightly warmed); some kitchens also offer a thoroughly cooked version. It is commonly accompanied by ayib, a mild fresh cheese, and gomen or other greens, which balance the chile and richness. Preparation and accompaniments vary, so guests should choose the cooking option that suits them. This menu lists those options when the dish is available.","am":"ክትፎ በደቡብ ኢትዮጵያ ከጉራጌ የምግብ ልማድ ጋር በጥብቅ የተያያዘ በጥሩ የተከተፈ የበሬ ሥጋ ምግብ ነው። ሥጋው በሚጥሚጣ፣ ብዙ ጊዜ ሙቀት ያለው ቅመም፣ እና በንጥር ቅቤ፣ በሽታ ያላቸው ነገሮች የተቀመመ የተጣራ ቅቤ፣ ይቀመማል። ሥጋውን በጥሩ ሁኔታ መክተፍ ቅመሙ በእኩል እንዲሸፍነው ይረዳል፤ ቅቤውም መዓዛና ጠጋ ያለ ጣዕም ይጨምራል። ክትፎ በባህላዊ ሁኔታ ጥሬ (ጥሬ) ወይም በትንሹ ሞቅ ተደርጎ (ለብለብ) ይቀርባል፤ አንዳንድ ኩሽናዎች በደንብ የበሰለ ምርጫም ይሰጣሉ። ብዙ ጊዜ ከአይብና ከጎመን ወይም ከሌሎች ቅጠላ ቅጠሎች ጋር ይቀርባል፤ እነዚህ የቅመሙንና የቅቤውን ጣዕም ያስታምማሉ። አዘገጃጀቱና አብሮ የሚቀርበው ከኩሽና ወደ ኩሽና ሊለያይ ይችላል፤ እንግዶች የሚመቻቸውን የአበሳሰል ምርጫ ይወስኑ። ይህ ምናሌ ምግቡ ሲኖር የአበሳሰል አማራጮቹን ያሳያል።"}$j$, 58000, 'mains', false, $j${"label":{"en":"Cooked","am":"አበሳሰል"},"choices":[{"id":"raw","name":{"en":"Raw (tere)","am":"ጥሬ"},"price":0,"dish":null},{"id":"leb-leb","name":{"en":"Lightly warmed","am":"ለብለብ"},"price":0,"dish":null},{"id":"cooked","name":{"en":"Cooked","am":"የበሰለ"},"price":0,"dish":null}]}$j$, $j$[]$j$, $j$[{"ing":"beef"},{"ing":"mitmita","optional":true},{"ing":"niter-kibbeh","optional":true},{"ing":"ayib","optional":true},{"ing":"gomen","optional":true},{"ing":"kocho","optional":true},{"ing":"chili","optional":true}]$j$, 'kitfo', 'https://images.unsplash.com/photo-1781685891312-2d8f7eba4c1d?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1639664342827-2d68822c55c9?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1765338915553-6e02fe63ff4f?w=640&q=70&auto=format&fit=crop"]$j$, 3),
  ('beyaynetu', $j${"en":"Beyaynetu","am":"በያይነቱ"}$j$, $j${"en":"A colourful platter of shiro, misir, gomen, atkilt and more.","am":"ሽሮ፣ ምስር፣ ጎመን፣ አትክልት እና ሌሎችም።"}$j$, $j${"en":"Beyaynetu means a varied assortment: several dishes are arranged together on a shared injera platter rather than served as one stew. A typical selection may include shiro, lentils, greens and seasoned vegetables, giving the plate contrasting colours, textures and flavours. Injera acts as both the base and the utensil: diners tear off pieces and use them to pick up whichever stew they want. The combination is especially familiar during Ethiopian Orthodox fasting periods, when many people avoid animal products and restaurants prepare plant-based versions. Ingredients can change with the season and the kitchen, so the exact assortment is not fixed. This menu describes a platter with shiro, misir, gomen, atkilt and other sides; ask the restaurant about the current selection if you need ingredient details.","am":"በያይነቱ ማለት የተለያዩ ነገሮች በአንድ ላይ የቀረቡበት ማለት ነው፤ ብዙ ምግቦች በአንድ የጋራ እንጀራ ላይ ይደረደራሉ፣ አንድ ወጥ ብቻ አይደለም። የተለመደ ምርጫ ሽሮ፣ ምስር፣ ጎመንና የተቀመሙ አትክልቶችን ሊያካትት ይችላል፤ ይህም የተለያዩ ቀለሞችን፣ አቀማመጦችንና ጣዕሞችን ይፈጥራል። እንጀራው መሠረትም መብልያም ነው፤ ተመጋቢዎች ቁራጭ እየቀደዱ የፈለጉትን ወጥ ይወስዳሉ። ብዙ ሰዎች ከእንስሳት የተገኙ ምግቦችን በሚተዉባቸው የኢትዮጵያ ኦርቶዶክስ የጾም ጊዜያት ይህ ጥምረት በተለይ የታወቀ ነው። ንጥረ ነገሮቹ እንደ ወቅቱና እንደ ኩሽናው ሊቀየሩ ስለሚችሉ ቋሚ ዝርዝር የለውም። ይህ ምናሌ ሽሮ፣ ምስር፣ ጎመን፣ አትክልትና ሌሎች ጎደሎዎች ያሉበትን ሳህን ይገልጻል፤ የአሁኑን ንጥረ ነገር ለማወቅ ምግብ ቤቱን ይጠይቁ።"}$j$, 32000, 'fasting', true, null, $j$[{"id":"extra-injera","name":{"en":"Extra injera","am":"ተጨማሪ እንጀራ"},"price":30,"ing":"injera"}]$j$, $j$[{"ing":"injera"},{"ing":"shiro"},{"ing":"lentils"},{"ing":"gomen","optional":true},{"ing":"vegetables","optional":true},{"ing":"tomato","optional":true},{"ing":"ayib","optional":true},{"ing":"chili","optional":true}]$j$, 'beyaynetu', 'https://images.unsplash.com/photo-1765338915553-6e02fe63ff4f?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1639664342827-2d68822c55c9?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1763951719324-d1ff7eff0f7b?w=640&q=70&auto=format&fit=crop"]$j$, 4),
  ('shiro', $j${"en":"Shiro Tegabino","am":"ሽሮ ተጋቢኖ"}$j$, $j${"en":"Bubbling chickpea stew served in a clay pot.","am":"በሸክላ ድስት የሚቀርብ የሽምብራ ወጥ።"}$j$, $j${"en":"Shiro begins with chickpeas that are dried and ground into a fine flour, then stirred into a seasoned liquid to make a smooth stew. Onion, garlic and other aromatics can build savoury depth, while the amount of berbere or other spice determines its colour and heat. Slow, steady stirring helps the flour cook through and keeps the texture cohesive. Tegabino refers to a hearty style often served bubbling in a small clay pot, which keeps the stew warm at the table. Shiro is a familiar everyday Ethiopian dish as well as a valued plant-based option during fasting; recipes vary by region and household. It is usually eaten with injera, which complements its thick, scoopable consistency.","am":"ሽሮ የሚጀምረው ሽምብራን አድርቆ በመፍጨት ወደ ጥሩ ዱቄት በማድረግ ነው፤ ከዚያም ዱቄቱ በቅመም ያለ ፈሳሽ ውስጥ ተቀላቅሎ ለስላሳ ወጥ ይሆናል። ሽንኩርት፣ ነጭ ሽንኩርትና ሌሎች ሽታ ያላቸው ንጥረ ነገሮች ጣዕሙን ያጠናክራሉ፤ የበርበሬ መጠን ደግሞ ቀለሙንና ሙቀቱን ይወስናል። በቀስታ እያነቃቁ ማብሰል ዱቄቱ እንዲበስልና ወጡ እንዳይለያይ ይረዳል። ተጋቢኖ ብዙ ጊዜ በትንሽ የሸክላ ድስት ሞቅ ብሎ የሚቀርብ ጠጋ ያለ የሽሮ አቀራረብ ነው፤ ድስቱም ምግቡን ሞቅ አድርጎ ይጠብቃል። ሽሮ በየቀኑ በኢትዮጵያ የሚበላ ምግብ ሲሆን በጾም ወቅትም የሚመረጥ ከእፅዋት ብቻ የተዘጋጀ ምግብ ነው፤ አሰራሩ እንደ ቤትና እንደ አካባቢ ይለያያል። ወፍራምና በእንጀራ ለመውሰድ ተስማሚ ስለሆነ ከእንጀራ ጋር ብዙ ጊዜ ይቀርባል።"}$j$, 26000, 'fasting', true, null, $j$[]$j$, $j$[{"ing":"shiro"},{"ing":"injera"},{"ing":"onion","optional":true},{"ing":"garlic","optional":true},{"ing":"chili","optional":true},{"ing":"niter-kibbeh","optional":true},{"ing":"tomato","optional":true}]$j$, 'shiro', 'https://images.unsplash.com/photo-1773209927898-a0a7e0a13125?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1765338915553-6e02fe63ff4f?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1763951719324-d1ff7eff0f7b?w=640&q=70&auto=format&fit=crop"]$j$, 5),
  ('lunch-combo', $j${"en":"Lunch Combo","am":"የምሳ ጥምር"}$j$, $j${"en":"Any main with a drink. Upgrade the drink for a small charge.","am":"ማንኛውም ዋና ምግብ ከመጠጥ ጋር።"}$j$, $j${"en":"This combo pairs one main with a drink, making it easy to put together a complete lunch in a single order. Choose from the listed mains, then select the drink or upgrade if those options are available. Each component is made and served according to its own recipe, so the combo brings together different cooking traditions rather than changing the preparation of the main itself. In Ethiopia, set meals are a practical way for cafés and restaurants to offer a satisfying meal with a drink at a clear price. Exact portions and accompaniments can vary by restaurant. The choices shown here describe this menu’s set; check the option list for what is included today.","am":"ይህ ጥምረት አንድ ዋና ምግብን ከመጠጥ ጋር ያቀርባል፤ በአንድ ጊዜ ሙሉ ምሳ ለማዘዝ ያስችላል። ከተዘረዘሩት ዋና ምግቦች ይምረጡ፣ ከዚያም የቀረበውን መጠጥ ወይም ካለ የማሻሻያ አማራጭ ይምረጡ። እያንዳንዱ ክፍል በራሱ አሰራር ይዘጋጃልና ይቀርባል፤ ስለዚህ ጥምረቱ የዋናውን ምግብ አሰራር ከመቀየር ይልቅ የተለያዩ የምግብ አቀራረቦችን ያገናኛል። በኢትዮጵያ ካፌዎችና ምግብ ቤቶች የተወሰነ ዋጋ ያለው ጥምር ምግብ ሙሉ ምግብን ከመጠጥ ጋር ለማቅረብ ተግባራዊ መንገድ ነው። የምግቡ መጠንና አብሮ የሚቀርበው እንደ ምግብ ቤቱ ሊለያይ ይችላል። የዛሬውን ምርጫና የተካተቱትን ነገሮች ለማወቅ በአማራጮች ዝርዝር ይመልከቱ።"}$j$, 56000, 'combos', true, $j${"label":{"en":"Choose a main","am":"ዋና ምግብ ይምረጡ"},"choices":[{"id":"tibs","name":{"en":"Tibs","am":"ጥብስ"},"price":0,"dish":"special-tibs"},{"id":"doro","name":{"en":"Doro Wat","am":"ዶሮ ወጥ"},"price":0,"dish":"doro-wat"},{"id":"beyaynetu","name":{"en":"Beyaynetu","am":"በያይነቱ"},"price":-60,"dish":"beyaynetu"}]}$j$, $j$[{"id":"juice","name":{"en":"Upgrade to fresh juice","am":"ወደ ትኩስ ጭማቂ"},"price":40,"ing":"mango"},{"id":"macchiato","name":{"en":"Add a macchiato","am":"ማኪያቶ ጨምር"},"price":45,"ing":"milk"}]$j$, $j$[{"ing":"injera"}]$j$, 'tibs', 'https://images.unsplash.com/photo-1639664342827-2d68822c55c9?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1771285119318-b342c3ecc51c?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1577223220266-f3edaed48f68?w=640&q=70&auto=format&fit=crop"]$j$, 6),
  ('buna', $j${"en":"Buna (coffee)","am":"ቡና"}$j$, $j${"en":"Traditional Ethiopian coffee.","am":"ባህላዊ የኢትዮጵያ ቡና።"}$j$, $j${"en":"A cup of buna begins with roasted coffee beans ground shortly before brewing so their aroma is still vivid. In a traditional coffee gathering, the grounds are brewed in a jebena, and the coffee is poured into small cups for guests to share; the gathering can be as much about conversation and welcome as the drink itself. The aroma of roasting beans and the unhurried serving make coffee a social ritual in many Ethiopian homes. This menu offers a cup inspired by that tradition, while the exact roast, strength and serving style depend on the café. Ask the team if you would like to know whether this serving includes sugar or other additions.","am":"አንድ ኩባያ ቡና የሚጀምረው የተቆላ የቡና ፍሬን መፍጨት ነው፤ ቡናው ከመፍላቱ በፊት ሲፈጭ መዓዛው ይጠበቃል። በባህላዊ የቡና ግብዣ የተፈጨው ቡና በጀበና ይፈላል፣ ከዚያም ለእንግዶች በትንንሽ ስኒዎች ይከፋፈላል፤ ግብዣው ስለ መጠጡ ብቻ ሳይሆን ስለ ውይይትና እንግዳ መቀበልም ነው። የሚቆላው ቡና መዓዛና በትዕግስት ማቅረቡ በብዙ የኢትዮጵያ ቤቶች ውስጥ የቡና ሥነ ሥርዓትን ማኅበራዊ ልማድ ያደርገዋል። ይህ ምናሌ ከዚያ ወግ ተነስቶ አንድ ኩባያ ያቀርባል፤ የቡናው መጠበስ፣ ጥንካሬና አቀራረብ ግን እንደ ካፌው ይለያያሉ። ስኳር ወይም ሌላ ጨማሪ ነገር እንዳለበት ለማወቅ ሰራተኞቹን ይጠይቁ።"}$j$, 6000, 'drinks', true, null, $j$[]$j$, $j$[{"ing":"coffee"}]$j$, 'buna', 'https://images.unsplash.com/photo-1774529233247-d3f34ed11994?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1709719263827-2d3c00d8d19e?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=640&q=70&auto=format&fit=crop"]$j$, 7),
  ('macchiato', $j${"en":"Macchiato","am":"ማኪያቶ"}$j$, $j${"en":"Espresso with steamed milk.","am":"ኤስፕሬሶ ከወተት ጋር።"}$j$, $j${"en":"A macchiato starts with a concentrated espresso shot, then receives a small amount of steamed milk. The milk softens espresso’s intensity without hiding the coffee flavour, creating a compact drink with a creamy top. Baristas may vary the milk texture and the balance of coffee to milk, so the cup can differ from one café to another. Coffee is central to Ethiopian hospitality and everyday café life, and the macchiato has become a widely enjoyed local café choice. This description follows the menu’s espresso-and-milk preparation; ask about dairy-free milk or sweetness if you need a particular version.","am":"ማኪያቶ በጥንካሬ የተዘጋጀ ኤስፕሬሶ ቡና ይዞ ይጀምራል፣ ከዚያም ትንሽ የተነፈሰ ወተት ይጨመርበታል። ወተቱ የቡናውን ጣዕም ሳይሸፍን ጥንካሬውን ያለሰልሳል፤ ከላይም ክሬም ያለው ትንሽ መጠጥ ይፈጥራል። የወተቱ አረፋና የቡና-ወተት መጠን እንደ ባሪስታው ሊለያይ ይችላል፣ ስለዚህ ከካፌ ወደ ካፌ የሚቀርበው ኩባያ ሊለያይ ይችላል። ቡና በኢትዮጵያ እንግዳ መቀበልና የዕለት ተዕለት የካፌ ሕይወት ውስጥ ዋና ቦታ አለው፤ ማኪያቶም በአገር ውስጥ ካፌዎች በሰፊው የሚወደድ ምርጫ ሆኗል። ይህ መግለጫ በኤስፕሬሶና በወተት የሚዘጋጀውን የምናሌውን አቀራረብ ይከተላል፤ ያለ ወተት ወይም ያለ ስኳር ከፈለጉ ይጠይቁ።"}$j$, 7000, 'drinks', true, null, $j$[]$j$, $j$[{"ing":"coffee"},{"ing":"milk"}]$j$, 'macchiato', 'https://images.unsplash.com/photo-1709719263827-2d3c00d8d19e?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1774529233247-d3f34ed11994?w=640&q=70&auto=format&fit=crop"]$j$, 8),
  ('spris', $j${"en":"Spris juice","am":"ስፕሪስ ጭማቂ"}$j$, $j${"en":"Layered avocado, mango and papaya.","am":"አቮካዶ፣ ማንጎ እና ፓፓያ።"}$j$, $j${"en":"Spris is a layered fruit drink made by blending ripe avocado, mango and papaya separately, then pouring each mixture into a glass with care. Keeping the layers distinct creates its bright bands of colour; stirring them together gives a smoother, blended flavour. Avocado contributes a creamy texture, while mango and papaya bring sweetness and fruit aroma. The balance depends on the ripeness of the fruit, so each serving can taste a little different. Colourful mixed juices are a familiar sight in Ethiopian cafés and juice bars, where fresh fruit is often served as a snack or a cool accompaniment. This menu’s version uses the three fruits listed above; ask about added sugar or other ingredients.","am":"ስፕሪስ የበሰለ አቮካዶን፣ ማንጎንና ፓፓያን ለየብቻ በመፍጨት በጥንቃቄ በኩባያ ውስጥ በደረጃ የሚደረድር የፍራፍሬ መጠጥ ነው። ንብርብሮቹ ሳይቀላቀሉ ሲቀመጡ ብሩህ ቀለሞቹ ይታያሉ፤ ሲቀላቀሉ ግን የተዋሃደ ጣዕም ይሰጣሉ። አቮካዶ ክሬም ያለ ለስላሳነት ይጨምራል፤ ማንጎና ፓፓያ ደግሞ ጣፋጭነትና የፍራፍሬ መዓዛ ያመጣሉ። የፍራፍሬዎቹ መብሰል ስለሚለያይ የእያንዳንዱ ኩባያ ጣዕም ትንሽ ሊለያይ ይችላል። ባለቀለም ድብልቅ ጭማቂዎች በኢትዮጵያ ካፌዎችና የጭማቂ ቤቶች የተለመዱ ናቸው፤ ትኩስ ፍራፍሬም እንደ ቀላል መክሰስ ወይም ከምግብ ጋር የሚያድስ መጠጥ ይቀርባል። የዚህ ምናሌ ስፕሪስ ከላይ በተጠቀሱት ሶስት ፍራፍሬዎች ይዘጋጃል፤ ስኳር ወይም ሌላ ነገር እንዳለበት ይጠይቁ።"}$j$, 12000, 'drinks', true, null, $j$[]$j$, $j$[{"ing":"avocado"},{"ing":"mango"},{"ing":"papaya"}]$j$, 'spris', 'https://images.unsplash.com/photo-1497534446932-c925b458314e?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=640&q=70&auto=format&fit=crop"]$j$, 9),
  ('burger', $j${"en":"Classic Beef Burger","am":"ክላሲክ በርገር"}$j$, $j${"en":"Grilled beef patty with cheese, lettuce, tomato and pickles in a toasted bun.","am":"የተጠበሰ የበሬ ሥጋ ከአይብ፣ ሰላጣ፣ ቲማቲም እና ፒክልስ ጋር በዳቦ።"}$j$, $j${"en":"The patty is formed from seasoned ground beef and grilled until it reaches the selected doneness. A toasted bun helps hold the juices, while cheese softens against the hot meat and lettuce, tomato and pickles add crispness, freshness and acidity. Layering the ingredients just before serving keeps the bread from becoming soggy and makes each bite balanced. Burgers are a modern international comfort food that restaurants adapt to local tastes with different seasonings, sauces and sides. This menu’s classic version combines beef, cheese, lettuce, tomato and pickles; the cooking choice shown in the options affects how thoroughly the patty is cooked. Ask the restaurant about allergens or substitutions.","am":"የበርገር ሥጋው የተፈጨ የበሬ ሥጋን በቅመም በማቀላቀል ይሠራል፣ ከዚያም እንደተመረጠው የአበሳሰል ደረጃ ይጠበሳል። የተቆላው ዳቦ ጭማቂውን ለመያዝ ይረዳል፤ አይቡ በሙቅ ሥጋው ላይ ይለሰልሳል፣ ሰላጣ፣ ቲማቲምና ኮምጣጤ ደግሞ ትኩስነትና ትንሽ አሲዳማ ጣዕም ይጨምራሉ። ንጥረ ነገሮቹን ከማቅረብ በፊት መደርደር ዳቦው እንዳይረጥብ ይረዳል፣ እያንዳንዱም ንክሻ የተመጣጠነ ጣዕም ያገኛል። በርገር ዘመናዊ ዓለም አቀፍ ተወዳጅ ምግብ ሲሆን ምግብ ቤቶች በተለያዩ ቅመሞች፣ ሶሶችና ጎደሎዎች ከአካባቢው ጣዕም ጋር ያስማሙታል። የዚህ ምናሌ ክላሲክ አቀራረብ የበሬ ሥጋ፣ አይብ፣ ሰላጣ፣ ቲማቲምና ኮምጣጤን ያጣምራል፤ በአማራጮቹ ያለው ምርጫ ሥጋው ምን ያህል እንደሚበስል ይወስናል። ስለ አለርጂ ወይም ሌላ ነገር መቀየር ለምግብ ቤቱ ይጠይቁ።"}$j$, 48000, 'international', true, $j${"label":{"en":"Cooked","am":"አበሳሰል"},"choices":[{"id":"medium","name":{"en":"Medium","am":"መካከለኛ"},"price":0,"dish":null},{"id":"well-done","name":{"en":"Well done","am":"በደንብ የበሰለ"},"price":0,"dish":null}]}$j$, $j$[{"id":"extra-cheese","name":{"en":"Extra cheese","am":"ተጨማሪ አይብ"},"price":40,"ing":"cheese"},{"id":"side-fries","name":{"en":"Side of fries","am":"የድንች ጥብስ"},"price":90,"ing":"potatoes"}]$j$, $j$[{"ing":"beef"},{"ing":"bun"},{"ing":"cheese","optional":true},{"ing":"lettuce","optional":true},{"ing":"sliced-tomato","optional":true},{"ing":"onion","optional":true},{"ing":"pickles","optional":true},{"ing":"chili","optional":true}]$j$, null, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1571091718767-18b5b1457add?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1550547660-d9450f859349?w=640&q=70&auto=format&fit=crop"]$j$, 10),
  ('pizza', $j${"en":"Margherita Pizza","am":"ማርጋሪታ ፒዛ"}$j$, $j${"en":"Wood-fired pizza with tomato sauce, mozzarella and fresh basil.","am":"በእንጨት እሳት የተጋገረ ፒዛ ከቲማቲም፣ ሞዛሬላ እና በሶብላ ጋር።"}$j$, $j${"en":"Margherita pizza keeps its topping list simple: tomato sauce, mozzarella and fresh basil over stretched dough. A hot oven cooks the base quickly, setting the crust while the cheese melts and the tomato stays bright. Basil is often added near the end so its fresh aroma remains noticeable. The style is associated with Naples, Italy, where pizza developed as an everyday food before becoming popular around the world. The familiar red, white and green ingredients are often said to echo the Italian flag, though the pizza’s history is more complex than one origin story. This menu describes a wood-fired version; oven, dough and bake time shape the final crust.","am":"ማርጋሪታ ፒዛ ቀላል የሆኑ ንጥረ ነገሮችን ይጠቀማል፤ ቲማቲም ሶስ፣ ሞዛሬላና ትኩስ በሶብላ በተዘረጋ ሊጥ ላይ ይቀመጣሉ። ሙቅ ምድጃ መሠረቱን በፍጥነት ያበስላል፤ ቅርፊቱ ይጠነክራል፣ አይቡ ይቀልጣል፣ ቲማቲሙም ትኩስ ጣዕሙን ይጠብቃል። በሶብላ ብዙ ጊዜ መጨረሻ ላይ ይጨመራል፣ እንዲሁም ትኩስ መዓዛው እንዲቆይ። ይህ አይነት ፒዛ ከጣሊያን ኔፕልስ ጋር ይያያዛል፤ በዚያ ፒዛ የዕለት ተዕለት ምግብ ሆኖ ከዚያም በዓለም ዙሪያ ተወዳጅ ሆነ። ቀይ፣ ነጭና አረንጓዴ ንጥረ ነገሮቹ የጣሊያንን ባንዲራ እንደሚያስታውሱ ብዙ ጊዜ ይነገራል፤ የፒዛ ታሪክ ግን ከአንድ ታሪክ የበለጠ ውስብስብ ነው። ይህ ምናሌ በእንጨት እሳት የሚጋገር አቀራረብን ይገልጻል፤ ምድጃው፣ ሊጡና የማብሰያ ጊዜው የመጨረሻውን ቅርፊት ይወስናሉ።"}$j$, 65000, 'international', true, $j${"label":{"en":"Size","am":"መጠን"},"choices":[{"id":"medium","name":{"en":"Medium","am":"መካከለኛ"},"price":0,"dish":null},{"id":"large","name":{"en":"Large","am":"ትልቅ"},"price":180,"dish":null}]}$j$, $j$[{"id":"extra-cheese","name":{"en":"Extra cheese","am":"ተጨማሪ አይብ"},"price":60,"ing":"cheese"}]$j$, $j$[{"ing":"dough"},{"ing":"sliced-tomato"},{"ing":"cheese"},{"ing":"basil","optional":true},{"ing":"olives","optional":true},{"ing":"mushrooms","optional":true},{"ing":"onion","optional":true},{"ing":"green-pepper","optional":true},{"ing":"chili","optional":true}]$j$, null, 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1513104890138-7c749659a591?w=640&q=70&auto=format&fit=crop"]$j$, 11),
  ('spaghetti', $j${"en":"Spaghetti Bolognese","am":"ፓስታ በሥጋ"}$j$, $j${"en":"Spaghetti in a slow-cooked beef and tomato sauce, topped with cheese.","am":"ፓስታ በቀስታ በበሰለ የሥጋ እና የቲማቲም ሶስ፣ ከአይብ ጋር።"}$j$, $j${"en":"The sauce for this plate combines beef and tomato and is simmered so the meat cooks through and the flavours meld. Onion and garlic, when used, add a savoury base; the tomato brings acidity that balances the richness of the beef. The sauce is spooned over cooked spaghetti and finished with cheese, which melts slightly against the warm pasta. The name Bolognese points to Bologna, Italy, and the region’s ragù tradition, though this familiar international pasta dish is not identical to every local ragù recipe. Cooking time and ingredients vary between kitchens. This menu’s description is a restaurant-style adaptation; ask about the exact ingredients if you have dietary needs.","am":"የዚህ ምግብ ሶስ የበሬ ሥጋንና ቲማቲምን ያጣምራል፤ ሥጋው እስኪበስልና ጣዕሞቹ እስኪዋሃዱ ድረስ በቀስታ ይቀቀላል። ሽንኩርትና ነጭ ሽንኩርት ካሉበት ጣፋጭ መሠረት ይፈጥራሉ፤ ቲማቲሙ ደግሞ የሥጋውን ጠጋ ያለ ጣዕም የሚያስታምም አሲዳማነት ይጨምራል። ሶሱ በበሰለ ስፓጌቲ ላይ ይጨመራል፣ ከዚያም በአይብ ይጠናቀቃል፤ አይቡ በሙቅ ፓስታ ላይ ትንሽ ይቀልጣል። ቦሎኛ የሚለው ስም ከጣሊያን ቦሎኛ ከተማና ከአካባቢው የራጉ አሰራር ጋር ይያያዛል፤ ይህ ዓለም አቀፍ የፓስታ ምግብ ግን ከእያንዳንዱ የአካባቢ ራጉ አሰራር ጋር ተመሳሳይ አይደለም። የማብሰያ ጊዜና ንጥረ ነገሮች እንደ ኩሽናው ይለያያሉ። የዚህ ምናሌ መግለጫ የምግብ ቤት አቀራረብ ነው፤ የምግብ ገደብ ካለዎት ትክክለኛውን ንጥረ ነገር ይጠይቁ።"}$j$, 38000, 'international', true, null, $j$[]$j$, $j$[{"ing":"pasta"},{"ing":"beef"},{"ing":"sliced-tomato"},{"ing":"cheese","optional":true},{"ing":"onion","optional":true},{"ing":"garlic","optional":true},{"ing":"basil","optional":true},{"ing":"chili","optional":true}]$j$, null, 'https://images.unsplash.com/photo-1622973536968-3ead9e780960?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1551892374-ecf8754cf8b0?w=640&q=70&auto=format&fit=crop"]$j$, 12),
  ('club-sandwich', $j${"en":"Club Sandwich","am":"ክለብ ሳንድዊች"}$j$, $j${"en":"Toasted triple-decker with chicken, egg, lettuce, tomato and cheese.","am":"ባለ ሶስት ደረጃ ሳንድዊች ከዶሮ፣ እንቁላል፣ ሰላጣ፣ ቲማቲም እና አይብ ጋር።"}$j$, $j${"en":"A club sandwich is assembled in layers: toasted bread supports chicken, egg, lettuce, tomato and cheese, with another slice separating the fillings. Toasting gives the bread structure and a warm crunch, while the fresh vegetables bring coolness and contrast. The finished stack is often cut into triangles so it is easier to handle and share, and may be held together with picks. The sandwich became a familiar café and hotel meal and has many regional versions, including different meats, sauces and extra layers. This menu follows the chicken-and-egg style described above; exact sauces and preparation can vary, so check with the restaurant about ingredients.","am":"ክለብ ሳንድዊች በደረጃ ይዘጋጃል፤ የተቆላ ዳቦ ዶሮን፣ እንቁላልን፣ ሰላጣን፣ ቲማቲምንና አይብን ይይዛል፣ ሌላ የዳቦ ቁራጭም ንጥረ ነገሮቹን ይለያል። ዳቦውን መቆላት ጠንካራ አቀማመጥና ሞቅ ያለ ቁርጭምጭሚት ይሰጠዋል፤ ትኩስ አትክልቶቹ ግን ቀዝቃዛነትና ልዩነት ያመጣሉ። የተደረደረው ሳንድዊች ለመያዝና ለመካፈል ቀላል እንዲሆን በሦስት ማዕዘን ይቆረጣል፤ አንዳንዴም በትንንሽ እንጨቶች ይያያዛል። ይህ ሳንድዊች በካፌዎችና ሆቴሎች የታወቀ ምግብ ሆኖ በተለያዩ ሥጋዎች፣ ሶሶችና ተጨማሪ ደረጃዎች ብዙ አቀራረቦች አሉት። ይህ ምናሌ ከዶሮና እንቁላል ጋር የተገለጸውን አይነት ይከተላል፤ ሶሶቹና ዝርዝር አሰራሩ ሊለያዩ ስለሚችሉ ንጥረ ነገሮቹን ምግብ ቤቱን ይጠይቁ።"}$j$, 42000, 'international', true, null, $j$[{"id":"side-fries","name":{"en":"Side of fries","am":"የድንች ጥብስ"},"price":90,"ing":"potatoes"}]$j$, $j$[{"ing":"bread"},{"ing":"chicken"},{"ing":"egg","optional":true},{"ing":"lettuce","optional":true},{"ing":"sliced-tomato","optional":true},{"ing":"cheese","optional":true},{"ing":"pickles","optional":true}]$j$, null, 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1553909489-cd47e0907980?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=640&q=70&auto=format&fit=crop"]$j$, 13),
  ('fried-chicken', $j${"en":"Crispy Chicken & Fries","am":"ክሪስፒ ዶሮ ከድንች ጋር"}$j$, $j${"en":"Golden fried chicken pieces with fries and a garlic dip.","am":"የተጠበሰ ዶሮ ከድንች ጥብስ እና የነጭ ሽንኩርት ሶስ ጋር።"}$j$, $j${"en":"Chicken pieces are seasoned, coated and fried until the exterior turns crisp and golden and the meat is fully cooked. A crunchy coating contrasts with the tender chicken inside; the result depends on the cut, seasoning and frying method. The pieces are served with fries for a hearty plate and a garlic dip that adds a savoury, pungent note. Fried chicken has developed in many places and food traditions, with each kitchen using its own marinades, coatings and spices rather than one universal recipe. This menu describes a simple chicken-and-fries version. Ask the restaurant about the coating, frying oil and dip ingredients if you have allergies or dietary requirements.","am":"የዶሮ ቁርጥራጮች በቅመም ይቀመማሉ፣ በሽፋን ይሸፈናሉ፣ ከዚያም ውጫዊው ክፍል እስኪቆላና ወርቃማ እስኪሆን እና ሥጋው ሙሉ በሙሉ እስኪበስል ይጠበሳሉ። ቁርጭምጭሚቱ ያለው ሽፋን ከውስጡ ለስላሳ ዶሮ ጋር ይለያያል፤ ውጤቱም እንደ ሥጋው ክፍል፣ ቅመምና የመጥበሻ ዘዴ ይለያያል። ዶሮው ሙሉ ምግብ እንዲሆን ከድንች ጥብስ ጋር ይቀርባል፤ የነጭ ሽንኩርት ሶስም ጠንካራና ጣፋጭ ጣዕም ይጨምራል። የተጠበሰ ዶሮ በብዙ አገሮችና የምግብ ባህሎች ውስጥ ተለያይቶ ተዘጋጅቷል፤ እያንዳንዱ ኩሽና የራሱን ማሪኔድ፣ ሽፋንና ቅመም ይጠቀማል። ይህ ምናሌ ቀላል የዶሮና የድንች ጥብስ አቀራረብን ይገልጻል። አለርጂ ወይም የምግብ ገደብ ካለዎት የሽፋኑን፣ የመጥበሻ ዘይቱንና የሶሱን ንጥረ ነገሮች ምግብ ቤቱን ይጠይቁ።"}$j$, 52000, 'international', true, null, $j$[]$j$, $j$[{"ing":"chicken"},{"ing":"potatoes"},{"ing":"garlic","optional":true},{"ing":"chili","optional":true},{"ing":"lemon","optional":true}]$j$, null, 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1562967914-608f82629710?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=640&q=70&auto=format&fit=crop"]$j$, 14),
  ('iced-latte', $j${"en":"Iced Latte","am":"አይስድ ላቴ"}$j$, $j${"en":"Ethiopian espresso over ice with cold milk.","am":"የኢትዮጵያ ኤስፕሬሶ በበረዶ እና በቀዝቃዛ ወተት።"}$j$, $j${"en":"An iced latte combines espresso with cold milk and ice. The espresso is brewed first, then poured over ice so it cools quickly while retaining its roasted aroma; milk softens the coffee’s intensity and gives the drink a smooth body. Stirring blends the two, while leaving it layered lets the guest taste the espresso first. The balance depends on the coffee shot, milk quantity and how quickly the ice melts. Ethiopia’s long coffee-growing and drinking traditions meet contemporary café styles in drinks like this. This menu lists Ethiopian espresso and cold milk; ask whether it is sweetened, what milk is used, or if a non-dairy alternative is available.","am":"አይስድ ላቴ ኤስፕሬሶን ከቀዝቃዛ ወተትና በረዶ ጋር ያጣምራል። ኤስፕሬሶው መጀመሪያ ይፈላል፣ ከዚያም በረዶ ላይ ይፈስሳል፤ ይህም የተቆላ ቡናውን መዓዛ እየጠበቀ በፍጥነት እንዲቀዘቅዝ ያደርጋል። ወተቱ የቡናውን ጥንካሬ ያለሰልሳልና ለስላሳ አቀማመጥ ይሰጠዋል። ሲቀላቀል ጣዕሞቹ ይዋሃዳሉ፤ በደረጃ ሲቀርብ ግን ተመጋቢው መጀመሪያ የኤስፕሬሶውን ጣዕም ሊለይ ይችላል። የቡናውና የወተቱ ሚዛን እንደ ኤስፕሬሶው መጠን፣ የወተቱ መጠንና የበረዶው መቅለጥ ይለያያል። በዚህ አይነት መጠጥ የኢትዮጵያ ረጅም የቡና አብቃይነትና የመጠጣት ልማድ ከዘመናዊ የካፌ አቀራረብ ጋር ይገናኛሉ። ይህ ምናሌ የኢትዮጵያ ኤስፕሬሶንና ቀዝቃዛ ወተትን ይጠቅሳል፤ ስኳር እንዳለበት፣ ምን አይነት ወተት እንደሚጠቀም ወይም ከወተት ውጭ አማራጭ እንዳለ ይጠይቁ።"}$j$, 13000, 'drinks', true, null, $j$[]$j$, $j$[{"ing":"coffee"},{"ing":"milk"}]$j$, null, 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1709719263827-2d3c00d8d19e?w=640&q=70&auto=format&fit=crop"]$j$, 15),
  ('lemonade', $j${"en":"Fresh Lemonade","am":"ትኩስ ሎሚናት"}$j$, $j${"en":"Squeezed lemons with mint, lightly sweet.","am":"ትኩስ ሎሚ ከናና ጋር።"}$j$, $j${"en":"Fresh lemonade is made by squeezing lemons and mixing the juice with water, mint and a little sweetness. The citrus brings a sharp, bright acidity; mint lends a cooling aroma, and sugar or another sweetener can soften the tartness. Chilling the drink and adding ice makes it especially refreshing alongside a spiced meal. The balance is easy to adjust, since lemons vary in size and acidity and people prefer different sweetness levels. Lemon-based drinks are enjoyed in many regions, with local herbs and serving customs shaping each version. This menu describes lemonade with mint and light sweetness; ask the restaurant about the sweetener and whether the mint is included in your serving.","am":"ትኩስ ሎሚናት ሎሚን በመጭመቅ ጭማቂውን ከውሃ፣ ናናና ትንሽ ጣፋጭ ነገር ጋር በማቀላቀል ይዘጋጃል። ሎሚው ግልጽና አሲዳማ ጣዕም ይሰጣል፤ ናና የሚያቀዘቅዝ መዓዛ ይጨምራል፣ ስኳር ወይም ሌላ ጣፋጭ ነገርም ጣርታውን ያለሰልሳል። መጠጡን ማቀዝቀዝና በረዶ መጨመር ከቅመም ያለ ምግብ ጋር በተለይ የሚያድስ ያደርገዋል። ሎሚዎች በመጠንና በአሲድነት ስለሚለያዩ፣ ሰዎችም የተለያየ ጣፋጭነት ስለሚመርጡ ሚዛኑ በቀላሉ ሊቀየር ይችላል። የሎሚ መጠጦች በብዙ ክልሎች ይወደዳሉ፤ የአካባቢ ቅጠሎችና የማቅረብ ልማዶች እያንዳንዱን አይነት ይለያያሉ። ይህ ምናሌ ከናናና ቀላል ጣፋጭነት ጋር የሚቀርብ ሎሚናትን ይገልጻል፤ ስለ ጣፋጩ ነገርና ናናው በኩባያዎ ውስጥ እንዳለ ምግብ ቤቱን ይጠይቁ።"}$j$, 10000, 'drinks', true, null, $j$[]$j$, $j$[{"ing":"lemon"},{"ing":"mint","optional":true}]$j$, null, 'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=640&q=70&auto=format&fit=crop', $j$["https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=640&q=70&auto=format&fit=crop","https://images.unsplash.com/photo-1497534446932-c925b458314e?w=640&q=70&auto=format&fit=crop"]$j$, 16)
) as v(key, name, description, story, price, category, available, options, upgrades, recipe, art, photo, gallery, sequence)
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

-- Ingredients (data.js ingredients: low, full = max(start stock, 4 x low), kind)
insert into public.ingredients (branch_id, key, name, kind, low_level, full_level, sequence)
select b.id, v.key, v.name::jsonb, v.kind, v.low_level, v.full_level, v.sequence from public.branches b, (values
  ('injera', $j${"en":"Injera","am":"እንጀራ"}$j$, 'other', 10, 60, 1),
  ('chicken', $j${"en":"Chicken","am":"ዶሮ"}$j$, 'meat', 4, 16, 2),
  ('egg', $j${"en":"Egg","am":"እንቁላል"}$j$, 'dairy', 4, 16, 3),
  ('beef', $j${"en":"Beef","am":"የበሬ ሥጋ"}$j$, 'meat', 5, 20, 4),
  ('berbere', $j${"en":"Berbere sauce","am":"የበርበሬ ወጥ"}$j$, 'other', 8, 40, 5),
  ('onion', $j${"en":"Onion","am":"ሽንኩርት"}$j$, 'produce', 8, 40, 6),
  ('rosemary', $j${"en":"Rosemary","am":"ሮዝመሪ"}$j$, 'produce', 5, 30, 7),
  ('green-pepper', $j${"en":"Green pepper","am":"ቃሪያ"}$j$, 'produce', 5, 25, 8),
  ('awaze', $j${"en":"Awaze","am":"አዋዜ"}$j$, 'other', 4, 16, 9),
  ('mitmita', $j${"en":"Mitmita","am":"ሚጥሚጣ"}$j$, 'other', 4, 20, 10),
  ('niter-kibbeh', $j${"en":"Niter kibbeh","am":"ንጥር ቅቤ"}$j$, 'dairy', 5, 25, 11),
  ('ayib', $j${"en":"Ayib (cheese)","am":"አይብ"}$j$, 'dairy', 4, 16, 12),
  ('gomen', $j${"en":"Gomen (greens)","am":"ጎመን"}$j$, 'produce', 4, 16, 13),
  ('shiro', $j${"en":"Shiro","am":"ሽሮ"}$j$, 'other', 5, 20, 14),
  ('lentils', $j${"en":"Lentils (misir)","am":"ምስር"}$j$, 'other', 5, 20, 15),
  ('vegetables', $j${"en":"Vegetables (atkilt)","am":"አትክልት"}$j$, 'produce', 5, 20, 16),
  ('tomato', $j${"en":"Tomato salad","am":"የቲማቲም ሰላጣ"}$j$, 'produce', 4, 16, 17),
  ('coffee', $j${"en":"Coffee","am":"ቡና"}$j$, 'drinks', 10, 50, 18),
  ('milk', $j${"en":"Milk","am":"ወተት"}$j$, 'dairy', 5, 20, 19),
  ('avocado', $j${"en":"Avocado","am":"አቮካዶ"}$j$, 'produce', 3, 12, 20),
  ('mango', $j${"en":"Mango","am":"ማንጎ"}$j$, 'produce', 3, 12, 21),
  ('papaya', $j${"en":"Papaya","am":"ፓፓያ"}$j$, 'produce', 3, 12, 22),
  ('garlic', $j${"en":"Garlic","am":"ነጭ ሽንኩርት"}$j$, 'produce', 5, 30, 23),
  ('ginger', $j${"en":"Ginger","am":"ዝንጅብል"}$j$, 'produce', 5, 25, 24),
  ('kocho', $j${"en":"Kocho","am":"ቆጮ"}$j$, 'produce', 4, 16, 25),
  ('chili', $j${"en":"Fresh chili","am":"ትኩስ ቃሪያ"}$j$, 'produce', 4, 20, 26),
  ('bun', $j${"en":"Burger bun","am":"የበርገር ዳቦ"}$j$, 'other', 6, 24, 27),
  ('bread', $j${"en":"Sandwich bread","am":"የሳንድዊች ዳቦ"}$j$, 'other', 6, 24, 28),
  ('dough', $j${"en":"Pizza dough","am":"የፒዛ ሊጥ"}$j$, 'other', 4, 16, 29),
  ('pasta', $j${"en":"Spaghetti","am":"ፓስታ"}$j$, 'other', 5, 25, 30),
  ('cheese', $j${"en":"Cheese","am":"ቺዝ"}$j$, 'dairy', 6, 30, 31),
  ('lettuce', $j${"en":"Lettuce","am":"ሰላጣ"}$j$, 'produce', 5, 20, 32),
  ('sliced-tomato', $j${"en":"Tomato","am":"ቲማቲም"}$j$, 'produce', 6, 30, 33),
  ('pickles', $j${"en":"Pickles","am":"ፒክልስ"}$j$, 'other', 4, 16, 34),
  ('basil', $j${"en":"Basil","am":"በሶብላ"}$j$, 'produce', 4, 16, 35),
  ('olives', $j${"en":"Olives","am":"ወይራ"}$j$, 'produce', 4, 16, 36),
  ('mushrooms', $j${"en":"Mushrooms","am":"እንጉዳይ"}$j$, 'produce', 4, 16, 37),
  ('potatoes', $j${"en":"Potatoes (fries)","am":"ድንች"}$j$, 'produce', 8, 40, 38),
  ('lemon', $j${"en":"Lemon","am":"ሎሚ"}$j$, 'produce', 6, 25, 39),
  ('mint', $j${"en":"Mint","am":"ናና"}$j$, 'produce', 4, 16, 40)
) as v(key, name, kind, low_level, full_level, sequence)
where b.key = 'habesha-kitchen'
on conflict (branch_id, key) do nothing;

-- Starting stock: one count per ingredient, only if it has no stock history yet
insert into public.stock_moves (branch_id, ingredient_id, kind, qty, counted, reference)
select i.branch_id, i.id, 'count', 0, v.qty, 'Demo starting stock' from public.ingredients i join public.branches b on b.id = i.branch_id and b.key = 'habesha-kitchen' join (values
  ('injera', 60),
  ('chicken', 12),
  ('egg', 3),
  ('beef', 20),
  ('berbere', 40),
  ('onion', 40),
  ('rosemary', 30),
  ('green-pepper', 25),
  ('awaze', 15),
  ('mitmita', 20),
  ('niter-kibbeh', 25),
  ('ayib', 10),
  ('gomen', 15),
  ('shiro', 20),
  ('lentils', 20),
  ('vegetables', 20),
  ('tomato', 15),
  ('coffee', 50),
  ('milk', 20),
  ('avocado', 4),
  ('mango', 8),
  ('papaya', 8),
  ('garlic', 30),
  ('ginger', 25),
  ('kocho', 12),
  ('chili', 20),
  ('bun', 24),
  ('bread', 20),
  ('dough', 14),
  ('pasta', 25),
  ('cheese', 30),
  ('lettuce', 20),
  ('sliced-tomato', 30),
  ('pickles', 15),
  ('basil', 12),
  ('olives', 15),
  ('mushrooms', 12),
  ('potatoes', 40),
  ('lemon', 25),
  ('mint', 15)
) as v(key, qty) on v.key = i.key
where not exists (select 1 from public.stock_moves m where m.ingredient_id = i.id);

-- The demo staff: a Supabase Auth account each (staff ID lowercased @staff.rmg.app, password
-- demo1234), and their staff row. The account ids are fixed, so running this again changes nothing.
drop table if exists pg_temp.demo_staff;
create temporary table demo_staff (staff_id text, name text, roles text[]);
insert into demo_staff values
  ('M-3001', 'Hanna', array['manager']),
  ('O-3000', 'Yonas', array['manager', 'owner']),
  ('W-4001', 'Dawit', array['waiter']),
  ('W-4002', 'Meron', array['waiter']),
  ('K-1001', 'Abebe', array['kitchen']),
  ('K-1002', 'Tigist', array['kitchen']),
  ('B-5001', 'Liya', array['barista']),
  ('C-2001', 'Selam', array['cashier']);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000',
  md5('rmg-demo-staff-' || d.staff_id)::uuid,
  'authenticated', 'authenticated',
  lower(d.staff_id) || '@staff.rmg.app',
  extensions.crypt('demo1234', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}'::jsonb,
  jsonb_build_object('staff_id', d.staff_id, 'name', d.name),
  now(), now(),
  '', '', '', ''
from demo_staff d
on conflict do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select
  u.id, u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
from demo_staff d
join auth.users u on u.email = lower(d.staff_id) || '@staff.rmg.app'
on conflict do nothing;

insert into public.staff (user_id, branch_id, staff_id, name, roles)
select u.id, b.id, d.staff_id, d.name, d.roles
from demo_staff d
join auth.users u on u.email = lower(d.staff_id) || '@staff.rmg.app'
join public.branches b on b.key = 'habesha-kitchen'
on conflict (branch_id, staff_id) do nothing;

-- Who serves which table and who covers which station, as in the demo
update public.tables t set waiter_id = s.id
from public.branches b, public.staff s
where b.key = 'habesha-kitchen' and t.branch_id = b.id and s.branch_id = b.id and t.waiter_id is null
  and s.staff_id = case when t.key in ('t1', 't2', 't3', 't4') then 'W-4001' else 'W-4002' end;

insert into public.station_members (branch_id, station_id, staff_id)
select b.id, st.id, s.id
from public.branches b
join (values ('K-1001', 'hot'), ('K-1001', 'fasting'), ('K-1002', 'drinks')) as v(staff, station) on true
join public.staff s on s.branch_id = b.id and s.staff_id = v.staff
join public.stations st on st.branch_id = b.id and st.key = v.station
where b.key = 'habesha-kitchen'
on conflict do nothing;

drop table if exists pg_temp.demo_staff;
