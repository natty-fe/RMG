// Demo data only. In production this comes from the backend API, scoped by business and branch.

export const restaurants = [
  {
    id: 'habesha-kitchen',
    name: { en: 'Habesha Kitchen (demo)', am: 'ሐበሻ ኪችን (ማሳያ)' },
    area: { en: 'Bole, Addis Ababa', am: 'ቦሌ፣ አዲስ አበባ' },
    cuisine: { en: 'Ethiopian · Traditional', am: 'ኢትዮጵያዊ · ባህላዊ' },
    address: 'Bole Road, Addis Ababa',
    lat: 8.9953,
    lng: 38.7892,
    tone: 'from-red-700 to-amber-600',
    open: true,
    takeaway: true,
    tables: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'],
  },
]

// A branch's menu categories start from these; the manager edits them in Settings
export const defaultCategories = [
  { id: 'mains', name: { en: 'Mains', am: 'ዋና ምግቦች' }, drink: false },
  { id: 'fasting', name: { en: 'Fasting', am: 'የጾም' }, drink: false },
  { id: 'combos', name: { en: 'Combos', am: 'ጥምር' }, drink: false },
  { id: 'international', name: { en: 'International', am: 'ዓለም አቀፍ' }, drink: false },
  { id: 'drinks', name: { en: 'Drinks', am: 'መጠጦች' }, drink: true },
]

// Additional categories available in the customer menu filter. Managers can still add
// restaurant-specific categories in Settings; those remain available alongside these.
export const additionalCategories = [
  ['ethiopian-breakfast', 'Ethiopian breakfast', false],
  ['ethiopian-stews', 'Ethiopian stews', false],
  ['grilled-meat', 'Grilled meat', false],
  ['soups', 'Soups', false],
  ['salads', 'Salads', false],
  ['pizza', 'Pizza', false],
  ['burgers', 'Burgers', false],
  ['pasta', 'Pasta', false],
  ['sandwiches', 'Sandwiches', false],
  ['sides', 'Sides', false],
  ['desserts', 'Desserts', false],
  ['coffee-tea', 'Coffee & tea', true],
  ['fresh-juice', 'Fresh juice', true],
  ['soft-drinks', 'Soft drinks', true],
  ['beer', 'Beer', true],
  ['wine', 'Wine', true],
  ['spirits', 'Spirits', true],
  ['cocktails', 'Cocktails', true],
].map(([id, name, drink]) => ({ id, name: { en: name, am: name, om: name }, drink }))

// Shared demo menu; each restaurant would have its own branch-level menu.
export const menu = [
  {
    id: 'doro-wat',
    category: 'mains',
    name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' },
    desc: { en: 'Slow-cooked chicken in berbere sauce with a boiled egg, served on injera.', am: 'በበርበሬ የበሰለ ዶሮ ከእንቁላል ጋር፣ በእንጀራ።' },
    story: {
      en: 'Doro wat is a deeply seasoned chicken stew whose flavour develops as it cooks gently in berbere. The spice blend gives the sauce its warmth, colour and layered aroma; the chicken slowly takes on that flavour as it softens. A boiled egg is commonly added near the end so it warms in the sauce without falling apart. It is served over or alongside injera, whose soft, tangy surface is used to scoop up both the chicken and the rich sauce. In Ethiopia, doro wat is widely associated with shared meals, celebrations and hospitality, though recipes and spice levels differ between households. This plate follows that familiar combination of chicken, berbere, egg and injera.',
      am: 'ዶሮ ወጥ በበርበሬ ተቀምሞ ቀስ ብሎ የሚበስል ጥልቅ ጣዕም ያለው የዶሮ ወጥ ነው። ቅመሙ ለሶሱ ሙቀት፣ ቀለምና የተደራረበ መዓዛ ይሰጠዋል፤ ዶሮውም እየለሰለሰ ጣዕሙን ይይዛል። የተቀቀለ እንቁላል ብዙ ጊዜ በመጨረሻ ይጨመራል፣ በሶሱ ውስጥ እንዲሞቅ እንጂ እንዳይፈርስ። ከእንጀራ ጋር ይቀርባል፤ እንጀራውም ዶሮውንና ጠጋ ያለውን ሶስ ለመውሰድ ይረዳል። በኢትዮጵያ ዶሮ ወጥ ከጋራ ምግብ፣ ከበዓልና ከእንግዳ ተቀባይነት ጋር ይያያዛል፤ የቤት አሰራርና የቅመም መጠን ግን ይለያያሉ። ይህ ምግብ ዶሮን፣ በርበሬን፣ እንቁላልንና እንጀራን የሚያጣምረውን የታወቀ አቀራረብ ይከተላል።',
    },
    price: 450,
    available: true,
    upgrades: [
      { id: 'extra-injera', name: { en: 'Extra injera', am: 'ተጨማሪ እንጀራ' }, price: 30 },
      { id: 'extra-egg', name: { en: 'Extra egg', am: 'ተጨማሪ እንቁላል' }, price: 25 },
    ],
  },
  {
    id: 'special-tibs',
    category: 'mains',
    name: { en: 'Special Tibs', am: 'ስፔሻል ጥብስ' },
    desc: { en: 'Pan-fried beef with onion, rosemary and green pepper.', am: 'በሽንኩርት፣ በሮዝመሪ እና በቃሪያ የተጠበሰ የበሬ ሥጋ።' },
    story: {
      en: 'Tibs is made by cutting beef into pieces and cooking it in a hot pan so the outside browns while the centre stays tender. Onion softens in the pan and adds sweetness; rosemary and green pepper bring a fresh, fragrant contrast. The order and timing of the ingredients affect whether the finished dish is juicy or more deeply seared, and kitchens often adjust the heat to suit their guests. Tibs is part of a broad Ethiopian tradition of serving seasoned meat, with different cuts, spices and accompaniments used from place to place. It is often eaten with injera or bread, which also helps gather the pan juices. This menu’s version highlights beef, onion, rosemary and green pepper, with a choice of spice level.',
      am: 'ጥብስ የበሬ ሥጋን ቁርጥራጭ አድርጎ በሙቅ ድስት በማብሰል ይዘጋጃል፤ ውጫዊው ክፍል ሲጠበስ ውስጡ ለስላሳ ይቆያል። ሽንኩርት በድስቱ ውስጥ ለስላሳ ሆኖ ጣፋጭነት ይጨምራል፤ ሮዝመሪና ቃሪያ ደግሞ ትኩስ መዓዛና የተለየ ጣዕም ያመጣሉ። ንጥረ ነገሮቹ የሚጨመሩበት ቅደም ተከተልና ጊዜ ምግቡ ጭማቂ እንዲኖረው ወይም በጥልቀት እንዲጠበስ ይወስናሉ፤ የቅመሙም መጠን እንደ ኩሽናው ይለያያል። ጥብስ በኢትዮጵያ የተቀመመ ሥጋን የማቅረብ ሰፊ ልማድ አካል ነው፤ የሥጋ ክፍሉ፣ ቅመሙና አብሮ የሚቀርበው ነገር ከቦታ ወደ ቦታ ይለያያሉ። ብዙ ጊዜ ከእንጀራ ወይም ከዳቦ ጋር ይበላል፤ እነዚህም የድስቱን ጭማቂ ለመውሰድ ይረዳሉ። የዚህ ሜኑ አቀራረብ የበሬ ሥጋን፣ ሽንኩርትን፣ ሮዝመሪንና ቃሪያን ያጣምራል፤ የቅመም መጠንም ይመረጣል።',
    },
    price: 520,
    available: true,
    options: {
      label: { en: 'How spicy?', am: 'ምን ያህል ቅመም?' },
      choices: [
        { id: 'mild', name: { en: 'Mild', am: 'ቀላል' }, price: 0 },
        { id: 'medium', name: { en: 'Medium', am: 'መካከለኛ' }, price: 0 },
        { id: 'hot', name: { en: 'Hot', am: 'ሀይለኛ' }, price: 0 },
      ],
    },
    upgrades: [{ id: 'awaze', name: { en: 'Side of awaze', am: 'አዋዜ' }, price: 20 }],
  },
  {
    id: 'kitfo',
    category: 'mains',
    name: { en: 'Kitfo', am: 'ክትፎ' },
    desc: { en: 'Minced beef with mitmita and niter kibbeh, with ayib and gomen.', am: 'በሚጥሚጣ እና በንጥር ቅቤ የተዘጋጀ ክትፎ፣ ከአይብ እና ጎመን ጋር።' },
    story: {
      en: 'Kitfo is a finely minced beef dish strongly associated with Gurage food traditions in southern Ethiopia. The meat is seasoned with mitmita, a vivid and often hot spice blend, and niter kibbeh, clarified butter infused with aromatics. The careful mincing helps the seasoning coat the beef evenly, while the butter adds fragrance and richness. Kitfo is traditionally served as tere (raw) or leb-leb (lightly warmed); some kitchens also offer a thoroughly cooked version. It is commonly accompanied by ayib, a mild fresh cheese, and gomen or other greens, which balance the chile and richness. Preparation and accompaniments vary, so guests should choose the cooking option that suits them. This menu lists those options when the dish is available.',
      am: 'ክትፎ በደቡብ ኢትዮጵያ ከጉራጌ የምግብ ልማድ ጋር በጥብቅ የተያያዘ በጥሩ የተከተፈ የበሬ ሥጋ ምግብ ነው። ሥጋው በሚጥሚጣ፣ ብዙ ጊዜ ሙቀት ያለው ቅመም፣ እና በንጥር ቅቤ፣ በሽታ ያላቸው ነገሮች የተቀመመ የተጣራ ቅቤ፣ ይቀመማል። ሥጋውን በጥሩ ሁኔታ መክተፍ ቅመሙ በእኩል እንዲሸፍነው ይረዳል፤ ቅቤውም መዓዛና ጠጋ ያለ ጣዕም ይጨምራል። ክትፎ በባህላዊ ሁኔታ ጥሬ (ጥሬ) ወይም በትንሹ ሞቅ ተደርጎ (ለብለብ) ይቀርባል፤ አንዳንድ ኩሽናዎች በደንብ የበሰለ ምርጫም ይሰጣሉ። ብዙ ጊዜ ከአይብና ከጎመን ወይም ከሌሎች ቅጠላ ቅጠሎች ጋር ይቀርባል፤ እነዚህ የቅመሙንና የቅቤውን ጣዕም ያስታምማሉ። አዘገጃጀቱና አብሮ የሚቀርበው ከኩሽና ወደ ኩሽና ሊለያይ ይችላል፤ እንግዶች የሚመቻቸውን የአበሳሰል ምርጫ ይወስኑ። ይህ ሜኑ ምግቡ ሲኖር የአበሳሰል አማራጮቹን ያሳያል።',
    },
    price: 580,
    available: false,
    options: {
      label: { en: 'Cooked', am: 'አበሳሰል' },
      choices: [
        { id: 'raw', name: { en: 'Raw (tere)', am: 'ጥሬ' }, price: 0 },
        { id: 'leb-leb', name: { en: 'Lightly warmed', am: 'ለብለብ' }, price: 0 },
        { id: 'cooked', name: { en: 'Cooked', am: 'የበሰለ' }, price: 0 },
      ],
    },
  },
  {
    id: 'beyaynetu',
    category: 'fasting',
    name: { en: 'Beyaynetu', am: 'በያይነቱ' },
    desc: { en: 'A colourful platter of shiro, misir, gomen, atkilt and more.', am: 'ሽሮ፣ ምስር፣ ጎመን፣ አትክልት እና ሌሎችም።' },
    story: {
      en: 'Beyaynetu means a varied assortment: several dishes are arranged together on a shared injera platter rather than served as one stew. A typical selection may include shiro, lentils, greens and seasoned vegetables, giving the plate contrasting colours, textures and flavours. Injera acts as both the base and the utensil: diners tear off pieces and use them to pick up whichever stew they want. The combination is especially familiar during Ethiopian Orthodox fasting periods, when many people avoid animal products and restaurants prepare plant-based versions. Ingredients can change with the season and the kitchen, so the exact assortment is not fixed. This menu describes a platter with shiro, misir, gomen, atkilt and other sides; ask the restaurant about the current selection if you need ingredient details.',
      am: 'በያይነቱ ማለት የተለያዩ ነገሮች በአንድ ላይ የቀረቡበት ማለት ነው፤ ብዙ ምግቦች በአንድ የጋራ እንጀራ ላይ ይደረደራሉ፣ አንድ ወጥ ብቻ አይደለም። የተለመደ ምርጫ ሽሮ፣ ምስር፣ ጎመንና የተቀመሙ አትክልቶችን ሊያካትት ይችላል፤ ይህም የተለያዩ ቀለሞችን፣ አቀማመጦችንና ጣዕሞችን ይፈጥራል። እንጀራው መሠረትም መብልያም ነው፤ ተመጋቢዎች ቁራጭ እየቀደዱ የፈለጉትን ወጥ ይወስዳሉ። ብዙ ሰዎች ከእንስሳት የተገኙ ምግቦችን በሚተዉባቸው የኢትዮጵያ ኦርቶዶክስ የጾም ጊዜያት ይህ ጥምረት በተለይ የታወቀ ነው። ንጥረ ነገሮቹ እንደ ወቅቱና እንደ ኩሽናው ሊቀየሩ ስለሚችሉ ቋሚ ዝርዝር የለውም። ይህ ሜኑ ሽሮ፣ ምስር፣ ጎመን፣ አትክልትና ሌሎች ጎደሎዎች ያሉበትን ሳህን ይገልጻል፤ የአሁኑን ንጥረ ነገር ለማወቅ ምግብ ቤቱን ይጠይቁ።',
    },
    price: 320,
    available: true,
    upgrades: [{ id: 'extra-injera', name: { en: 'Extra injera', am: 'ተጨማሪ እንጀራ' }, price: 30 }],
  },
  {
    id: 'shiro',
    category: 'fasting',
    name: { en: 'Shiro Tegabino', am: 'ሽሮ ተጋቢኖ' },
    desc: { en: 'Bubbling chickpea stew served in a clay pot.', am: 'በሸክላ ድስት የሚቀርብ የሽምብራ ወጥ።' },
    story: {
      en: 'Shiro begins with chickpeas that are dried and ground into a fine flour, then stirred into a seasoned liquid to make a smooth stew. Onion, garlic and other aromatics can build savoury depth, while the amount of berbere or other spice determines its colour and heat. Slow, steady stirring helps the flour cook through and keeps the texture cohesive. Tegabino refers to a hearty style often served bubbling in a small clay pot, which keeps the stew warm at the table. Shiro is a familiar everyday Ethiopian dish as well as a valued plant-based option during fasting; recipes vary by region and household. It is usually eaten with injera, which complements its thick, scoopable consistency.',
      am: 'ሽሮ የሚጀምረው ሽምብራን አድርቆ በመፍጨት ወደ ጥሩ ዱቄት በማድረግ ነው፤ ከዚያም ዱቄቱ በቅመም ያለ ፈሳሽ ውስጥ ተቀላቅሎ ለስላሳ ወጥ ይሆናል። ሽንኩርት፣ ነጭ ሽንኩርትና ሌሎች ሽታ ያላቸው ንጥረ ነገሮች ጣዕሙን ያጠናክራሉ፤ የበርበሬ መጠን ደግሞ ቀለሙንና ሙቀቱን ይወስናል። በቀስታ እያነቃቁ ማብሰል ዱቄቱ እንዲበስልና ወጡ እንዳይለያይ ይረዳል። ተጋቢኖ ብዙ ጊዜ በትንሽ የሸክላ ድስት ሞቅ ብሎ የሚቀርብ ጠጋ ያለ የሽሮ አቀራረብ ነው፤ ድስቱም ምግቡን ሞቅ አድርጎ ይጠብቃል። ሽሮ በየቀኑ በኢትዮጵያ የሚበላ ምግብ ሲሆን በጾም ወቅትም የሚመረጥ ከእፅዋት ብቻ የተዘጋጀ ምግብ ነው፤ አሰራሩ እንደ ቤትና እንደ አካባቢ ይለያያል። ወፍራምና በእንጀራ ለመውሰድ ተስማሚ ስለሆነ ከእንጀራ ጋር ብዙ ጊዜ ይቀርባል።',
    },
    price: 260,
    available: true,
  },
  {
    id: 'lunch-combo',
    category: 'combos',
    name: { en: 'Lunch Combo', am: 'የምሳ ጥምር' },
    desc: { en: 'Any main with a drink. Upgrade the drink for a small charge.', am: 'ማንኛውም ዋና ምግብ ከመጠጥ ጋር።' },
    story: {
      en: 'This combo pairs one main with a drink, making it easy to put together a complete lunch in a single order. Choose from the listed mains, then select the drink or upgrade if those options are available. Each component is made and served according to its own recipe, so the combo brings together different cooking traditions rather than changing the preparation of the main itself. In Ethiopia, set meals are a practical way for cafés and restaurants to offer a satisfying meal with a drink at a clear price. Exact portions and accompaniments can vary by restaurant. The choices shown here describe this menu’s set; check the option list for what is included today.',
      am: 'ይህ ጥምረት አንድ ዋና ምግብን ከመጠጥ ጋር ያቀርባል፤ በአንድ ጊዜ ሙሉ ምሳ ለማዘዝ ያስችላል። ከተዘረዘሩት ዋና ምግቦች ይምረጡ፣ ከዚያም የቀረበውን መጠጥ ወይም ካለ የማሻሻያ አማራጭ ይምረጡ። እያንዳንዱ ክፍል በራሱ አሰራር ይዘጋጃልና ይቀርባል፤ ስለዚህ ጥምረቱ የዋናውን ምግብ አሰራር ከመቀየር ይልቅ የተለያዩ የምግብ አቀራረቦችን ያገናኛል። በኢትዮጵያ ካፌዎችና ምግብ ቤቶች የተወሰነ ዋጋ ያለው ጥምር ምግብ ሙሉ ምግብን ከመጠጥ ጋር ለማቅረብ ተግባራዊ መንገድ ነው። የምግቡ መጠንና አብሮ የሚቀርበው እንደ ምግብ ቤቱ ሊለያይ ይችላል። የዛሬውን ምርጫና የተካተቱትን ነገሮች ለማወቅ በአማራጮች ዝርዝር ይመልከቱ።',
    },
    price: 560,
    available: true,
    options: {
      label: { en: 'Choose a main', am: 'ዋና ምግብ ይምረጡ' },
      choices: [
        { id: 'tibs', name: { en: 'Tibs', am: 'ጥብስ' }, price: 0 },
        { id: 'doro', name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' }, price: 0 },
        { id: 'beyaynetu', name: { en: 'Beyaynetu', am: 'በያይነቱ' }, price: -60 },
      ],
    },
    upgrades: [
      { id: 'juice', name: { en: 'Upgrade to fresh juice', am: 'ወደ ትኩስ ጭማቂ' }, price: 40 },
      { id: 'macchiato', name: { en: 'Add a macchiato', am: 'ማኪያቶ ጨምር' }, price: 45 },
    ],
  },
  {
    id: 'buna',
    category: 'drinks',
    name: { en: 'Buna (coffee)', am: 'ቡና' },
    desc: { en: 'Traditional Ethiopian coffee.', am: 'ባህላዊ የኢትዮጵያ ቡና።' },
    story: {
      en: 'A cup of buna begins with roasted coffee beans ground shortly before brewing so their aroma is still vivid. In a traditional coffee gathering, the grounds are brewed in a jebena, and the coffee is poured into small cups for guests to share; the gathering can be as much about conversation and welcome as the drink itself. The aroma of roasting beans and the unhurried serving make coffee a social ritual in many Ethiopian homes. This menu offers a cup inspired by that tradition, while the exact roast, strength and serving style depend on the café. Ask the team if you would like to know whether this serving includes sugar or other additions.',
      am: 'አንድ ኩባያ ቡና የሚጀምረው የተቆላ የቡና ፍሬን መፍጨት ነው፤ ቡናው ከመፍላቱ በፊት ሲፈጭ መዓዛው ይጠበቃል። በባህላዊ የቡና ግብዣ የተፈጨው ቡና በጀበና ይፈላል፣ ከዚያም ለእንግዶች በትንንሽ ስኒዎች ይከፋፈላል፤ ግብዣው ስለ መጠጡ ብቻ ሳይሆን ስለ ውይይትና እንግዳ መቀበልም ነው። የሚቆላው ቡና መዓዛና በትዕግስት ማቅረቡ በብዙ የኢትዮጵያ ቤቶች ውስጥ የቡና ሥነ ሥርዓትን ማኅበራዊ ልማድ ያደርገዋል። ይህ ሜኑ ከዚያ ወግ ተነስቶ አንድ ኩባያ ያቀርባል፤ የቡናው መጠበስ፣ ጥንካሬና አቀራረብ ግን እንደ ካፌው ይለያያሉ። ስኳር ወይም ሌላ ጨማሪ ነገር እንዳለበት ለማወቅ ሰራተኞቹን ይጠይቁ።',
    },
    price: 60,
    available: true,
  },
  {
    id: 'macchiato',
    category: 'drinks',
    name: { en: 'Macchiato', am: 'ማኪያቶ' },
    desc: { en: 'Espresso with steamed milk.', am: 'ኤስፕሬሶ ከወተት ጋር።' },
    story: {
      en: 'A macchiato starts with a concentrated espresso shot, then receives a small amount of steamed milk. The milk softens espresso’s intensity without hiding the coffee flavour, creating a compact drink with a creamy top. Baristas may vary the milk texture and the balance of coffee to milk, so the cup can differ from one café to another. Coffee is central to Ethiopian hospitality and everyday café life, and the macchiato has become a widely enjoyed local café choice. This description follows the menu’s espresso-and-milk preparation; ask about dairy-free milk or sweetness if you need a particular version.',
      am: 'ማኪያቶ በጥንካሬ የተዘጋጀ ኤስፕሬሶ ቡና ይዞ ይጀምራል፣ ከዚያም ትንሽ የተነፈሰ ወተት ይጨመርበታል። ወተቱ የቡናውን ጣዕም ሳይሸፍን ጥንካሬውን ያለሰልሳል፤ ከላይም ክሬም ያለው ትንሽ መጠጥ ይፈጥራል። የወተቱ አረፋና የቡና-ወተት መጠን እንደ ባሪስታው ሊለያይ ይችላል፣ ስለዚህ ከካፌ ወደ ካፌ የሚቀርበው ኩባያ ሊለያይ ይችላል። ቡና በኢትዮጵያ እንግዳ መቀበልና የዕለት ተዕለት የካፌ ሕይወት ውስጥ ዋና ቦታ አለው፤ ማኪያቶም በአገር ውስጥ ካፌዎች በሰፊው የሚወደድ ምርጫ ሆኗል። ይህ መግለጫ በኤስፕሬሶና በወተት የሚዘጋጀውን የሜኑውን አቀራረብ ይከተላል፤ ያለ ወተት ወይም ያለ ስኳር ከፈለጉ ይጠይቁ።',
    },
    price: 70,
    available: true,
  },
  {
    id: 'spris',
    category: 'drinks',
    name: { en: 'Spris juice', am: 'ስፕሪስ ጭማቂ' },
    desc: { en: 'Layered avocado, mango and papaya.', am: 'አቮካዶ፣ ማንጎ እና ፓፓያ።' },
    story: {
      en: 'Spris is a layered fruit drink made by blending ripe avocado, mango and papaya separately, then pouring each mixture into a glass with care. Keeping the layers distinct creates its bright bands of colour; stirring them together gives a smoother, blended flavour. Avocado contributes a creamy texture, while mango and papaya bring sweetness and fruit aroma. The balance depends on the ripeness of the fruit, so each serving can taste a little different. Colourful mixed juices are a familiar sight in Ethiopian cafés and juice bars, where fresh fruit is often served as a snack or a cool accompaniment. This menu’s version uses the three fruits listed above; ask about added sugar or other ingredients.',
      am: 'ስፕሪስ የበሰለ አቮካዶን፣ ማንጎንና ፓፓያን ለየብቻ በመፍጨት በጥንቃቄ በኩባያ ውስጥ በደረጃ የሚደረድር የፍራፍሬ መጠጥ ነው። ንብርብሮቹ ሳይቀላቀሉ ሲቀመጡ ብሩህ ቀለሞቹ ይታያሉ፤ ሲቀላቀሉ ግን የተዋሃደ ጣዕም ይሰጣሉ። አቮካዶ ክሬም ያለ ለስላሳነት ይጨምራል፤ ማንጎና ፓፓያ ደግሞ ጣፋጭነትና የፍራፍሬ መዓዛ ያመጣሉ። የፍራፍሬዎቹ መብሰል ስለሚለያይ የእያንዳንዱ ኩባያ ጣዕም ትንሽ ሊለያይ ይችላል። ባለቀለም ድብልቅ ጭማቂዎች በኢትዮጵያ ካፌዎችና የጭማቂ ቤቶች የተለመዱ ናቸው፤ ትኩስ ፍራፍሬም እንደ ቀላል መክሰስ ወይም ከምግብ ጋር የሚያድስ መጠጥ ይቀርባል። የዚህ ሜኑ ስፕሪስ ከላይ በተጠቀሱት ሶስት ፍራፍሬዎች ይዘጋጃል፤ ስኳር ወይም ሌላ ነገር እንዳለበት ይጠይቁ።',
    },
    price: 120,
    available: true,
  },
  // International favourites
  {
    id: 'burger',
    category: 'international',
    name: { en: 'Classic Beef Burger', am: 'ክላሲክ በርገር' },
    desc: { en: 'Grilled beef patty with cheese, lettuce, tomato and pickles in a toasted bun.', am: 'የተጠበሰ የበሬ ሥጋ ከአይብ፣ ሰላጣ፣ ቲማቲም እና ፒክልስ ጋር በዳቦ።' },
    story: {
      en: 'The patty is formed from seasoned ground beef and grilled until it reaches the selected doneness. A toasted bun helps hold the juices, while cheese softens against the hot meat and lettuce, tomato and pickles add crispness, freshness and acidity. Layering the ingredients just before serving keeps the bread from becoming soggy and makes each bite balanced. Burgers are a modern international comfort food that restaurants adapt to local tastes with different seasonings, sauces and sides. This menu’s classic version combines beef, cheese, lettuce, tomato and pickles; the cooking choice shown in the options affects how thoroughly the patty is cooked. Ask the restaurant about allergens or substitutions.',
      am: 'የበርገር ሥጋው የተፈጨ የበሬ ሥጋን በቅመም በማቀላቀል ይሠራል፣ ከዚያም እንደተመረጠው የአበሳሰል ደረጃ ይጠበሳል። የተቆላው ዳቦ ጭማቂውን ለመያዝ ይረዳል፤ አይቡ በሙቅ ሥጋው ላይ ይለሰልሳል፣ ሰላጣ፣ ቲማቲምና ኮምጣጤ ደግሞ ትኩስነትና ትንሽ አሲዳማ ጣዕም ይጨምራሉ። ንጥረ ነገሮቹን ከማቅረብ በፊት መደርደር ዳቦው እንዳይረጥብ ይረዳል፣ እያንዳንዱም ንክሻ የተመጣጠነ ጣዕም ያገኛል። በርገር ዘመናዊ ዓለም አቀፍ ተወዳጅ ምግብ ሲሆን ምግብ ቤቶች በተለያዩ ቅመሞች፣ ሶሶችና ጎደሎዎች ከአካባቢው ጣዕም ጋር ያስማሙታል። የዚህ ሜኑ ክላሲክ አቀራረብ የበሬ ሥጋ፣ አይብ፣ ሰላጣ፣ ቲማቲምና ኮምጣጤን ያጣምራል፤ በአማራጮቹ ያለው ምርጫ ሥጋው ምን ያህል እንደሚበስል ይወስናል። ስለ አለርጂ ወይም ሌላ ነገር መቀየር ለምግብ ቤቱ ይጠይቁ።',
    },
    price: 480,
    available: true,
    options: {
      label: { en: 'Cooked', am: 'አበሳሰል' },
      choices: [
        { id: 'medium', name: { en: 'Medium', am: 'መካከለኛ' }, price: 0 },
        { id: 'well-done', name: { en: 'Well done', am: 'በደንብ የበሰለ' }, price: 0 },
      ],
    },
    upgrades: [
      { id: 'extra-cheese', name: { en: 'Extra cheese', am: 'ተጨማሪ አይብ' }, price: 40 },
      { id: 'side-fries', name: { en: 'Side of fries', am: 'የድንች ጥብስ' }, price: 90 },
    ],
  },
  {
    id: 'pizza',
    category: 'international',
    name: { en: 'Margherita Pizza', am: 'ማርጋሪታ ፒዛ' },
    desc: { en: 'Wood-fired pizza with tomato sauce, mozzarella and fresh basil.', am: 'በእንጨት እሳት የተጋገረ ፒዛ ከቲማቲም፣ ሞዛሬላ እና በሶብላ ጋር።' },
    story: {
      en: 'Margherita pizza keeps its topping list simple: tomato sauce, mozzarella and fresh basil over stretched dough. A hot oven cooks the base quickly, setting the crust while the cheese melts and the tomato stays bright. Basil is often added near the end so its fresh aroma remains noticeable. The style is associated with Naples, Italy, where pizza developed as an everyday food before becoming popular around the world. The familiar red, white and green ingredients are often said to echo the Italian flag, though the pizza’s history is more complex than one origin story. This menu describes a wood-fired version; oven, dough and bake time shape the final crust.',
      am: 'ማርጋሪታ ፒዛ ቀላል የሆኑ ንጥረ ነገሮችን ይጠቀማል፤ ቲማቲም ሶስ፣ ሞዛሬላና ትኩስ በሶብላ በተዘረጋ ሊጥ ላይ ይቀመጣሉ። ሙቅ ምድጃ መሠረቱን በፍጥነት ያበስላል፤ ቅርፊቱ ይጠነክራል፣ አይቡ ይቀልጣል፣ ቲማቲሙም ትኩስ ጣዕሙን ይጠብቃል። በሶብላ ብዙ ጊዜ መጨረሻ ላይ ይጨመራል፣ እንዲሁም ትኩስ መዓዛው እንዲቆይ። ይህ አይነት ፒዛ ከጣሊያን ኔፕልስ ጋር ይያያዛል፤ በዚያ ፒዛ የዕለት ተዕለት ምግብ ሆኖ ከዚያም በዓለም ዙሪያ ተወዳጅ ሆነ። ቀይ፣ ነጭና አረንጓዴ ንጥረ ነገሮቹ የጣሊያንን ባንዲራ እንደሚያስታውሱ ብዙ ጊዜ ይነገራል፤ የፒዛ ታሪክ ግን ከአንድ ታሪክ የበለጠ ውስብስብ ነው። ይህ ሜኑ በእንጨት እሳት የሚጋገር አቀራረብን ይገልጻል፤ ምድጃው፣ ሊጡና የማብሰያ ጊዜው የመጨረሻውን ቅርፊት ይወስናሉ።',
    },
    price: 650,
    available: true,
    options: {
      label: { en: 'Size', am: 'መጠን' },
      choices: [
        { id: 'medium', name: { en: 'Medium', am: 'መካከለኛ' }, price: 0 },
        { id: 'large', name: { en: 'Large', am: 'ትልቅ' }, price: 180 },
      ],
    },
    upgrades: [{ id: 'extra-cheese', name: { en: 'Extra cheese', am: 'ተጨማሪ አይብ' }, price: 60 }],
  },
  {
    id: 'spaghetti',
    category: 'international',
    name: { en: 'Spaghetti Bolognese', am: 'ፓስታ በሥጋ' },
    desc: { en: 'Spaghetti in a slow-cooked beef and tomato sauce, topped with cheese.', am: 'ፓስታ በቀስታ በበሰለ የሥጋ እና የቲማቲም ሶስ፣ ከአይብ ጋር።' },
    story: {
      en: 'The sauce for this plate combines beef and tomato and is simmered so the meat cooks through and the flavours meld. Onion and garlic, when used, add a savoury base; the tomato brings acidity that balances the richness of the beef. The sauce is spooned over cooked spaghetti and finished with cheese, which melts slightly against the warm pasta. The name Bolognese points to Bologna, Italy, and the region’s ragù tradition, though this familiar international pasta dish is not identical to every local ragù recipe. Cooking time and ingredients vary between kitchens. This menu’s description is a restaurant-style adaptation; ask about the exact ingredients if you have dietary needs.',
      am: 'የዚህ ምግብ ሶስ የበሬ ሥጋንና ቲማቲምን ያጣምራል፤ ሥጋው እስኪበስልና ጣዕሞቹ እስኪዋሃዱ ድረስ በቀስታ ይቀቀላል። ሽንኩርትና ነጭ ሽንኩርት ካሉበት ጣፋጭ መሠረት ይፈጥራሉ፤ ቲማቲሙ ደግሞ የሥጋውን ጠጋ ያለ ጣዕም የሚያስታምም አሲዳማነት ይጨምራል። ሶሱ በበሰለ ስፓጌቲ ላይ ይጨመራል፣ ከዚያም በአይብ ይጠናቀቃል፤ አይቡ በሙቅ ፓስታ ላይ ትንሽ ይቀልጣል። ቦሎኛ የሚለው ስም ከጣሊያን ቦሎኛ ከተማና ከአካባቢው የራጉ አሰራር ጋር ይያያዛል፤ ይህ ዓለም አቀፍ የፓስታ ምግብ ግን ከእያንዳንዱ የአካባቢ ራጉ አሰራር ጋር ተመሳሳይ አይደለም። የማብሰያ ጊዜና ንጥረ ነገሮች እንደ ኩሽናው ይለያያሉ። የዚህ ሜኑ መግለጫ የምግብ ቤት አቀራረብ ነው፤ የምግብ ገደብ ካለዎት ትክክለኛውን ንጥረ ነገር ይጠይቁ።',
    },
    price: 380,
    available: true,
  },
  {
    id: 'club-sandwich',
    category: 'international',
    name: { en: 'Club Sandwich', am: 'ክለብ ሳንድዊች' },
    desc: { en: 'Toasted triple-decker with chicken, egg, lettuce, tomato and cheese.', am: 'ባለ ሶስት ደረጃ ሳንድዊች ከዶሮ፣ እንቁላል፣ ሰላጣ፣ ቲማቲም እና አይብ ጋር።' },
    story: {
      en: 'A club sandwich is assembled in layers: toasted bread supports chicken, egg, lettuce, tomato and cheese, with another slice separating the fillings. Toasting gives the bread structure and a warm crunch, while the fresh vegetables bring coolness and contrast. The finished stack is often cut into triangles so it is easier to handle and share, and may be held together with picks. The sandwich became a familiar café and hotel meal and has many regional versions, including different meats, sauces and extra layers. This menu follows the chicken-and-egg style described above; exact sauces and preparation can vary, so check with the restaurant about ingredients.',
      am: 'ክለብ ሳንድዊች በደረጃ ይዘጋጃል፤ የተቆላ ዳቦ ዶሮን፣ እንቁላልን፣ ሰላጣን፣ ቲማቲምንና አይብን ይይዛል፣ ሌላ የዳቦ ቁራጭም ንጥረ ነገሮቹን ይለያል። ዳቦውን መቆላት ጠንካራ አቀማመጥና ሞቅ ያለ ቁርጭምጭሚት ይሰጠዋል፤ ትኩስ አትክልቶቹ ግን ቀዝቃዛነትና ልዩነት ያመጣሉ። የተደረደረው ሳንድዊች ለመያዝና ለመካፈል ቀላል እንዲሆን በሦስት ማዕዘን ይቆረጣል፤ አንዳንዴም በትንንሽ እንጨቶች ይያያዛል። ይህ ሳንድዊች በካፌዎችና ሆቴሎች የታወቀ ምግብ ሆኖ በተለያዩ ሥጋዎች፣ ሶሶችና ተጨማሪ ደረጃዎች ብዙ አቀራረቦች አሉት። ይህ ሜኑ ከዶሮና እንቁላል ጋር የተገለጸውን አይነት ይከተላል፤ ሶሶቹና ዝርዝር አሰራሩ ሊለያዩ ስለሚችሉ ንጥረ ነገሮቹን ምግብ ቤቱን ይጠይቁ።',
    },
    price: 420,
    available: true,
    upgrades: [{ id: 'side-fries', name: { en: 'Side of fries', am: 'የድንች ጥብስ' }, price: 90 }],
  },
  {
    id: 'fried-chicken',
    category: 'international',
    name: { en: 'Crispy Chicken & Fries', am: 'ክሪስፒ ዶሮ ከድንች ጋር' },
    desc: { en: 'Golden fried chicken pieces with fries and a garlic dip.', am: 'የተጠበሰ ዶሮ ከድንች ጥብስ እና የነጭ ሽንኩርት ሶስ ጋር።' },
    story: {
      en: 'Chicken pieces are seasoned, coated and fried until the exterior turns crisp and golden and the meat is fully cooked. A crunchy coating contrasts with the tender chicken inside; the result depends on the cut, seasoning and frying method. The pieces are served with fries for a hearty plate and a garlic dip that adds a savoury, pungent note. Fried chicken has developed in many places and food traditions, with each kitchen using its own marinades, coatings and spices rather than one universal recipe. This menu describes a simple chicken-and-fries version. Ask the restaurant about the coating, frying oil and dip ingredients if you have allergies or dietary requirements.',
      am: 'የዶሮ ቁርጥራጮች በቅመም ይቀመማሉ፣ በሽፋን ይሸፈናሉ፣ ከዚያም ውጫዊው ክፍል እስኪቆላና ወርቃማ እስኪሆን እና ሥጋው ሙሉ በሙሉ እስኪበስል ይጠበሳሉ። ቁርጭምጭሚቱ ያለው ሽፋን ከውስጡ ለስላሳ ዶሮ ጋር ይለያያል፤ ውጤቱም እንደ ሥጋው ክፍል፣ ቅመምና የመጥበሻ ዘዴ ይለያያል። ዶሮው ሙሉ ምግብ እንዲሆን ከድንች ጥብስ ጋር ይቀርባል፤ የነጭ ሽንኩርት ሶስም ጠንካራና ጣፋጭ ጣዕም ይጨምራል። የተጠበሰ ዶሮ በብዙ አገሮችና የምግብ ባህሎች ውስጥ ተለያይቶ ተዘጋጅቷል፤ እያንዳንዱ ኩሽና የራሱን ማሪኔድ፣ ሽፋንና ቅመም ይጠቀማል። ይህ ሜኑ ቀላል የዶሮና የድንች ጥብስ አቀራረብን ይገልጻል። አለርጂ ወይም የምግብ ገደብ ካለዎት የሽፋኑን፣ የመጥበሻ ዘይቱንና የሶሱን ንጥረ ነገሮች ምግብ ቤቱን ይጠይቁ።',
    },
    price: 520,
    available: true,
  },
  {
    id: 'iced-latte',
    category: 'drinks',
    name: { en: 'Iced Latte', am: 'አይስድ ላቴ' },
    desc: { en: 'Ethiopian espresso over ice with cold milk.', am: 'የኢትዮጵያ ኤስፕሬሶ በበረዶ እና በቀዝቃዛ ወተት።' },
    story: {
      en: 'An iced latte combines espresso with cold milk and ice. The espresso is brewed first, then poured over ice so it cools quickly while retaining its roasted aroma; milk softens the coffee’s intensity and gives the drink a smooth body. Stirring blends the two, while leaving it layered lets the guest taste the espresso first. The balance depends on the coffee shot, milk quantity and how quickly the ice melts. Ethiopia’s long coffee-growing and drinking traditions meet contemporary café styles in drinks like this. This menu lists Ethiopian espresso and cold milk; ask whether it is sweetened, what milk is used, or if a non-dairy alternative is available.',
      am: 'አይስድ ላቴ ኤስፕሬሶን ከቀዝቃዛ ወተትና በረዶ ጋር ያጣምራል። ኤስፕሬሶው መጀመሪያ ይፈላል፣ ከዚያም በረዶ ላይ ይፈስሳል፤ ይህም የተቆላ ቡናውን መዓዛ እየጠበቀ በፍጥነት እንዲቀዘቅዝ ያደርጋል። ወተቱ የቡናውን ጥንካሬ ያለሰልሳልና ለስላሳ አቀማመጥ ይሰጠዋል። ሲቀላቀል ጣዕሞቹ ይዋሃዳሉ፤ በደረጃ ሲቀርብ ግን ተመጋቢው መጀመሪያ የኤስፕሬሶውን ጣዕም ሊለይ ይችላል። የቡናውና የወተቱ ሚዛን እንደ ኤስፕሬሶው መጠን፣ የወተቱ መጠንና የበረዶው መቅለጥ ይለያያል። በዚህ አይነት መጠጥ የኢትዮጵያ ረጅም የቡና አብቃይነትና የመጠጣት ልማድ ከዘመናዊ የካፌ አቀራረብ ጋር ይገናኛሉ። ይህ ሜኑ የኢትዮጵያ ኤስፕሬሶንና ቀዝቃዛ ወተትን ይጠቅሳል፤ ስኳር እንዳለበት፣ ምን አይነት ወተት እንደሚጠቀም ወይም ከወተት ውጭ አማራጭ እንዳለ ይጠይቁ።',
    },
    price: 130,
    available: true,
  },
  {
    id: 'lemonade',
    category: 'drinks',
    name: { en: 'Fresh Lemonade', am: 'ትኩስ ሎሚናት' },
    desc: { en: 'Squeezed lemons with mint, lightly sweet.', am: 'ትኩስ ሎሚ ከናና ጋር።' },
    story: {
      en: 'Fresh lemonade is made by squeezing lemons and mixing the juice with water, mint and a little sweetness. The citrus brings a sharp, bright acidity; mint lends a cooling aroma, and sugar or another sweetener can soften the tartness. Chilling the drink and adding ice makes it especially refreshing alongside a spiced meal. The balance is easy to adjust, since lemons vary in size and acidity and people prefer different sweetness levels. Lemon-based drinks are enjoyed in many regions, with local herbs and serving customs shaping each version. This menu describes lemonade with mint and light sweetness; ask the restaurant about the sweetener and whether the mint is included in your serving.',
      am: 'ትኩስ ሎሚናት ሎሚን በመጭመቅ ጭማቂውን ከውሃ፣ ናናና ትንሽ ጣፋጭ ነገር ጋር በማቀላቀል ይዘጋጃል። ሎሚው ግልጽና አሲዳማ ጣዕም ይሰጣል፤ ናና የሚያቀዘቅዝ መዓዛ ይጨምራል፣ ስኳር ወይም ሌላ ጣፋጭ ነገርም ጣርታውን ያለሰልሳል። መጠጡን ማቀዝቀዝና በረዶ መጨመር ከቅመም ያለ ምግብ ጋር በተለይ የሚያድስ ያደርገዋል። ሎሚዎች በመጠንና በአሲድነት ስለሚለያዩ፣ ሰዎችም የተለያየ ጣፋጭነት ስለሚመርጡ ሚዛኑ በቀላሉ ሊቀየር ይችላል። የሎሚ መጠጦች በብዙ ክልሎች ይወደዳሉ፤ የአካባቢ ቅጠሎችና የማቅረብ ልማዶች እያንዳንዱን አይነት ይለያያሉ። ይህ ሜኑ ከናናና ቀላል ጣፋጭነት ጋር የሚቀርብ ሎሚናትን ይገልጻል፤ ስለ ጣፋጩ ነገርና ናናው በኩባያዎ ውስጥ እንዳለ ምግብ ቤቱን ይጠይቁ።',
    },
    price: 100,
    available: true,
  },
]

export const findRestaurant = (id) => restaurants.find((r) => r.id === id)

// A real branch from the server, in the shape the guest pages use
const blank = { en: '', am: '' }
export const liveRestaurant = (branch) => ({ cuisine: blank, area: blank, tone: 'from-red-700 to-amber-600', tables: [], ...branch })

// Kitchen demo tickets
// The demo starts quiet: every order, bill and number on screen comes from what you do in it
export const initialTickets = []
export const initialBills = []

export const floor = [
  {
    id: 'hall',
    tables: [
      { id: 't1', name: '1', seats: 2, shape: 'round' },
      { id: 't2', name: '2', seats: 4, shape: 'square' },
      { id: 't3', name: '3', seats: 4, shape: 'square' },
      { id: 't4', name: '4', seats: 6, shape: 'long' },
      { id: 't5', name: '5', seats: 2, shape: 'round' },
      { id: 't6', name: '6', seats: 4, shape: 'square' },
    ],
  },
  {
    id: 'terrace',
    tables: [
      { id: 't7', name: '7', seats: 4, shape: 'round' },
      { id: 't8', name: '8', seats: 2, shape: 'round' },
    ],
  },
]

// The branch whose kitchen, floor and tills are live in the demo
export const demoRestaurantId = 'habesha-kitchen'

// The kinds of work a manager can give each kitchen worker, each covering some menu categories.
// A branch edits these in Settings; the server has the same starting set.
export const defaultStations = [
  { id: 'hot', name: { en: 'Hot kitchen', am: 'ትኩስ ወጥ ቤት' }, categories: ['mains', 'combos', 'international'] },
  { id: 'fasting', name: { en: 'Fasting dishes', am: 'የጾም ምግቦች' }, categories: ['fasting'] },
  { id: 'drinks', name: { en: 'Coffee & drinks', am: 'ቡና እና መጠጦች' }, categories: ['drinks'] },
]

export const defaultProviders = [
  { id: 'telebirr', name: 'telebirr', account: '', accountHolder: '', paymentInstruction: '' },
  { id: 'cbebirr', name: 'CBE Birr', account: '', accountHolder: '', paymentInstruction: '' },
  { id: 'cbe', name: 'CBE Bank', account: '', accountHolder: '', paymentInstruction: '' },
  { id: 'bank', name: 'Bank transfer', account: '', accountHolder: '', paymentInstruction: '' },
]

// Which station prepares a ticket line, found from the dish name in the current menu
export function stationOf(liveMenu, itemName, stations, categories = []) {
  const item = liveMenu.find((m) => m.name.en === itemName.en)
  const assigned = stations.find((s) => s.categories.includes(item?.category))
  if (assigned) return assigned.id

  const drinkCategories = new Set([
    'drinks',
    ...(Array.isArray(categories) ? categories.filter((category) => category.drink).map((category) => category.id) : []),
  ])
  if (drinkCategories.has(item?.category)) {
    const drinkStation = stations.find((station) => station.categories.some((id) => drinkCategories.has(id)))
    if (drinkStation) return drinkStation.id
  }

  return stations[0]?.id
}

// Ingredients (each of a kind: drinks, produce, meat, dairy or other) and what each dish is made of. `optional` ingredients can be left out by the guest.
// `low` and `full` are portion counts: at or under `low` it needs restocking, at `full` the shelf is full.
const baseIngredients = [
  { id: 'injera', name: { en: 'Injera', am: 'እንጀራ' }, low: 10, kind: 'other' },
  { id: 'chicken', name: { en: 'Chicken', am: 'ዶሮ' }, low: 4, kind: 'meat' },
  { id: 'egg', name: { en: 'Egg', am: 'እንቁላል' }, low: 4, kind: 'dairy' },
  { id: 'beef', name: { en: 'Beef', am: 'የበሬ ሥጋ' }, low: 5, kind: 'meat' },
  { id: 'berbere', name: { en: 'Berbere sauce', am: 'የበርበሬ ወጥ' }, low: 8, kind: 'other' },
  { id: 'onion', name: { en: 'Onion', am: 'ሽንኩርት' }, low: 8, kind: 'produce' },
  { id: 'rosemary', name: { en: 'Rosemary', am: 'ሮዝመሪ' }, low: 5, kind: 'produce' },
  { id: 'green-pepper', name: { en: 'Green pepper', am: 'ቃሪያ' }, low: 5, kind: 'produce' },
  { id: 'awaze', name: { en: 'Awaze', am: 'አዋዜ' }, low: 4, kind: 'other' },
  { id: 'mitmita', name: { en: 'Mitmita', am: 'ሚጥሚጣ' }, low: 4, kind: 'other' },
  { id: 'niter-kibbeh', name: { en: 'Niter kibbeh', am: 'ንጥር ቅቤ' }, low: 5, kind: 'dairy' },
  { id: 'ayib', name: { en: 'Ayib (cheese)', am: 'አይብ' }, low: 4, kind: 'dairy' },
  { id: 'gomen', name: { en: 'Gomen (greens)', am: 'ጎመን' }, low: 4, kind: 'produce' },
  { id: 'shiro', name: { en: 'Shiro', am: 'ሽሮ' }, low: 5, kind: 'other' },
  { id: 'lentils', name: { en: 'Lentils (misir)', am: 'ምስር' }, low: 5, kind: 'other' },
  { id: 'vegetables', name: { en: 'Vegetables (atkilt)', am: 'አትክልት' }, low: 5, kind: 'produce' },
  { id: 'tomato', name: { en: 'Tomato salad', am: 'የቲማቲም ሰላጣ' }, low: 4, kind: 'produce' },
  { id: 'coffee', name: { en: 'Coffee', am: 'ቡና' }, low: 10, kind: 'drinks' },
  { id: 'milk', name: { en: 'Milk', am: 'ወተት' }, low: 5, kind: 'dairy' },
  { id: 'avocado', name: { en: 'Avocado', am: 'አቮካዶ' }, low: 3, kind: 'produce' },
  { id: 'mango', name: { en: 'Mango', am: 'ማንጎ' }, low: 3, kind: 'produce' },
  { id: 'papaya', name: { en: 'Papaya', am: 'ፓፓያ' }, low: 3, kind: 'produce' },
  { id: 'garlic', name: { en: 'Garlic', am: 'ነጭ ሽንኩርት' }, low: 5, kind: 'produce' },
  { id: 'ginger', name: { en: 'Ginger', am: 'ዝንጅብል' }, low: 5, kind: 'produce' },
  { id: 'kocho', name: { en: 'Kocho', am: 'ቆጮ' }, low: 4, kind: 'produce' },
  { id: 'chili', name: { en: 'Fresh chili', am: 'ትኩስ ቃሪያ' }, low: 4, kind: 'produce' },
  { id: 'bun', name: { en: 'Burger bun', am: 'የበርገር ዳቦ' }, low: 6, kind: 'other' },
  { id: 'bread', name: { en: 'Sandwich bread', am: 'የሳንድዊች ዳቦ' }, low: 6, kind: 'other' },
  { id: 'dough', name: { en: 'Pizza dough', am: 'የፒዛ ሊጥ' }, low: 4, kind: 'other' },
  { id: 'pasta', name: { en: 'Spaghetti', am: 'ፓስታ' }, low: 5, kind: 'other' },
  { id: 'cheese', name: { en: 'Cheese', am: 'ቺዝ' }, low: 6, kind: 'dairy' },
  { id: 'lettuce', name: { en: 'Lettuce', am: 'ሰላጣ' }, low: 5, kind: 'produce' },
  { id: 'sliced-tomato', name: { en: 'Tomato', am: 'ቲማቲም' }, low: 6, kind: 'produce' },
  { id: 'pickles', name: { en: 'Pickles', am: 'ፒክልስ' }, low: 4, kind: 'other' },
  { id: 'basil', name: { en: 'Basil', am: 'በሶብላ' }, low: 4, kind: 'produce' },
  { id: 'olives', name: { en: 'Olives', am: 'ወይራ' }, low: 4, kind: 'produce' },
  { id: 'mushrooms', name: { en: 'Mushrooms', am: 'እንጉዳይ' }, low: 4, kind: 'produce' },
  { id: 'potatoes', name: { en: 'Potatoes (fries)', am: 'ድንች' }, low: 8, kind: 'produce' },
  { id: 'lemon', name: { en: 'Lemon', am: 'ሎሚ' }, low: 6, kind: 'produce' },
  { id: 'mint', name: { en: 'Mint', am: 'ናና' }, low: 4, kind: 'produce' },
]

// Portions in stock at the start of the demo; eggs and avocado are deliberately low
export const initialStock = {
  injera: 60, chicken: 12, egg: 3, beef: 20, berbere: 40, onion: 40, rosemary: 30, 'green-pepper': 25, awaze: 15, mitmita: 20,
  'niter-kibbeh': 25, ayib: 10, gomen: 15, shiro: 20, lentils: 20, vegetables: 20, tomato: 15, coffee: 50, milk: 20, avocado: 4, mango: 8, papaya: 8,
  garlic: 30, ginger: 25, kocho: 12, chili: 20,
  bun: 24, bread: 20, dough: 14, pasta: 25, cheese: 30, lettuce: 20, 'sliced-tomato': 30, pickles: 15, basil: 12, olives: 15, mushrooms: 12,
  potatoes: 40, lemon: 25, mint: 15,
}

// A full shelf is the demo's starting count, or four times the low mark when that is more
export const ingredients = baseIngredients.map((i) => ({ ...i, full: Math.max(initialStock[i.id] ?? 0, i.low * 4) }))

export const recipes = {
  'doro-wat': [
    { ing: 'chicken' }, { ing: 'berbere' }, { ing: 'injera' },
    { ing: 'egg', optional: true }, { ing: 'onion', optional: true }, { ing: 'garlic', optional: true }, { ing: 'ginger', optional: true }, { ing: 'niter-kibbeh', optional: true }, { ing: 'ayib', optional: true },
  ],
  'special-tibs': [
    { ing: 'beef' }, { ing: 'injera' },
    { ing: 'onion', optional: true }, { ing: 'rosemary', optional: true }, { ing: 'green-pepper', optional: true }, { ing: 'garlic', optional: true }, { ing: 'chili', optional: true }, { ing: 'awaze', optional: true }, { ing: 'niter-kibbeh', optional: true },
  ],
  kitfo: [
    { ing: 'beef' },
    { ing: 'mitmita', optional: true }, { ing: 'niter-kibbeh', optional: true }, { ing: 'ayib', optional: true }, { ing: 'gomen', optional: true }, { ing: 'kocho', optional: true }, { ing: 'chili', optional: true },
  ],
  beyaynetu: [
    { ing: 'injera' }, { ing: 'shiro' }, { ing: 'lentils' },
    { ing: 'gomen', optional: true }, { ing: 'vegetables', optional: true }, { ing: 'tomato', optional: true }, { ing: 'ayib', optional: true }, { ing: 'chili', optional: true },
  ],
  shiro: [
    { ing: 'shiro' }, { ing: 'injera' },
    { ing: 'onion', optional: true }, { ing: 'garlic', optional: true }, { ing: 'chili', optional: true }, { ing: 'niter-kibbeh', optional: true }, { ing: 'tomato', optional: true },
  ],
  'lunch-combo': [{ ing: 'injera' }],
  burger: [
    { ing: 'beef' }, { ing: 'bun' },
    { ing: 'cheese', optional: true }, { ing: 'lettuce', optional: true }, { ing: 'sliced-tomato', optional: true }, { ing: 'onion', optional: true }, { ing: 'pickles', optional: true }, { ing: 'chili', optional: true },
  ],
  pizza: [
    { ing: 'dough' }, { ing: 'sliced-tomato' }, { ing: 'cheese' },
    { ing: 'basil', optional: true }, { ing: 'olives', optional: true }, { ing: 'mushrooms', optional: true }, { ing: 'onion', optional: true }, { ing: 'green-pepper', optional: true }, { ing: 'chili', optional: true },
  ],
  spaghetti: [
    { ing: 'pasta' }, { ing: 'beef' }, { ing: 'sliced-tomato' },
    { ing: 'cheese', optional: true }, { ing: 'onion', optional: true }, { ing: 'garlic', optional: true }, { ing: 'basil', optional: true }, { ing: 'chili', optional: true },
  ],
  'club-sandwich': [
    { ing: 'bread' }, { ing: 'chicken' },
    { ing: 'egg', optional: true }, { ing: 'lettuce', optional: true }, { ing: 'sliced-tomato', optional: true }, { ing: 'cheese', optional: true }, { ing: 'pickles', optional: true },
  ],
  'fried-chicken': [{ ing: 'chicken' }, { ing: 'potatoes' }, { ing: 'garlic', optional: true }, { ing: 'chili', optional: true }, { ing: 'lemon', optional: true }],
  'iced-latte': [{ ing: 'coffee' }, { ing: 'milk' }],
  lemonade: [{ ing: 'lemon' }, { ing: 'mint', optional: true }],
  buna: [{ ing: 'coffee' }],
  macchiato: [{ ing: 'coffee' }, { ing: 'milk' }],
  spris: [{ ing: 'avocado' }, { ing: 'mango' }, { ing: 'papaya' }],
}

// Extras use up an ingredient too; combo choices stand for a whole dish
export const upgradeIngredient = { 'extra-injera': 'injera', 'extra-egg': 'egg', awaze: 'awaze', juice: 'mango', macchiato: 'milk', 'extra-cheese': 'cheese', 'side-fries': 'potatoes' }
export const comboDish = { tibs: 'special-tibs', doro: 'doro-wat', beyaynetu: 'beyaynetu' }

// Illustration used for each dish
export const dishArt = { 'doro-wat': 'doro', 'special-tibs': 'tibs', kitfo: 'kitfo', beyaynetu: 'beyaynetu', shiro: 'shiro', 'lunch-combo': 'tibs', buna: 'buna', macchiato: 'macchiato', spris: 'spris' }

// The starting menu as the manager edits it: each dish carries its own recipe, illustration,
// extras (with the ingredient each uses) and choices (a combo choice can stand for a whole dish)
export const seedMenu = () =>
  menu.map((m) => ({
    ...m,
    recipe: recipes[m.id] ?? [],
    art: dishArt[m.id] ?? null,
    photo: dishPhoto[m.id] ? photo(dishPhoto[m.id]) : null,
    gallery: (dishGallery[m.id] ?? []).map((id) => photo(id)),
    upgrades: m.upgrades?.map((u) => ({ ...u, ing: upgradeIngredient[u.id] ?? null })),
    options: m.options && { ...m.options, choices: m.options.choices.map((c) => ({ ...c, dish: comboDish[c.id] ?? null })) },
  }))

// Illustrations a manager can pick for a dish without a photo
export const artKinds = ['doro', 'tibs', 'kitfo', 'beyaynetu', 'shiro', 'buna', 'macchiato', 'spris']

// Built-in imagery is served from the optimized local WebP set; restaurant-uploaded photos
// remain their own URLs/data.
const imageUrls = (glob) => Object.fromEntries(Object.entries(glob).map(([path, url]) => [path.split('/').at(-1).replace(/\.webp$/, ''), url]))
const desktopWebp = imageUrls(import.meta.glob('../../assets/offline/photos-web/*.webp', { eager: true, query: '?url', import: 'default' }))
const mobileWebp = imageUrls(import.meta.glob('../../assets/offline/photos-mobile/*.webp', { eager: true, query: '?url', import: 'default' }))
export const photo = (id, w = 640) => (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches ? mobileWebp[id] : desktopWebp[id]) ?? `https://images.unsplash.com/photo-${id}?w=${w}&q=70&auto=format&fit=crop`
export const photos = {
  platter: '1765338915553-6e02fe63ff4f', // injera with shiro, misir and gomen
  injeraCooking: '1763951719324-d1ff7eff0f7b',
  clayPot: '1773209927898-a0a7e0a13125',
  sharedPlate: '1639664342827-2d68822c55c9',
  grill: '1771285119318-b342c3ecc51c',
  rawBeef: '1781685891312-2d8f7eba4c1d',
  wats: '1577223220266-f3edaed48f68',
  jebena: '1774529233247-d3f34ed11994',
  coffeeCup: '1709719263827-2d3c00d8d19e',
  juices: '1497534446932-c925b458314e',
  diningRoom: '1517248135467-4c7edcad34c4',
  pizza: '1513104890138-7c749659a591',
  burger: '1568901346375-23c9450c58cd',
  margherita: '1574071318508-1cdbab80d002',
  bolognese: '1622973536968-3ead9e780960',
  clubSandwich: '1528735602780-2552fd46c7af',
  friedChicken: '1626082927389-6cd097cdc6ec',
  icedLatte: '1517701604599-bb29b565090c',
  lemonade: '1621263764928-df1444c5e859',
}
export const dishPhoto = {
  'doro-wat': photos.wats,
  'special-tibs': photos.grill,
  kitfo: photos.rawBeef,
  beyaynetu: photos.platter,
  shiro: photos.clayPot,
  'lunch-combo': photos.sharedPlate,
  buna: photos.jebena,
  macchiato: photos.coffeeCup,
  spris: photos.juices,
  burger: photos.burger,
  pizza: photos.margherita,
  spaghetti: photos.bolognese,
  'club-sandwich': photos.clubSandwich,
  'fried-chicken': photos.friedChicken,
  'iced-latte': photos.icedLatte,
  lemonade: photos.lemonade,
}
// More photos of each dish; the guest swipes through them (the manager can add up to two more)
export const dishGallery = {
  'doro-wat': [photos.sharedPlate, photos.injeraCooking],
  'special-tibs': [photos.sharedPlate, photos.platter],
  kitfo: [photos.sharedPlate, photos.platter],
  beyaynetu: [photos.sharedPlate, photos.injeraCooking],
  shiro: [photos.platter, photos.injeraCooking],
  'lunch-combo': [photos.grill, photos.wats],
  buna: [photos.coffeeCup, '1495474472287-4d71bcdd2085'],
  macchiato: ['1495474472287-4d71bcdd2085', photos.jebena],
  spris: [photos.lemonade],
  burger: ['1571091718767-18b5b1457add', '1550547660-d9450f859349'],
  pizza: ['1565299624946-b28f40a0ae38', photos.pizza],
  spaghetti: ['1551892374-ecf8754cf8b0'],
  'club-sandwich': ['1553909489-cd47e0907980', '1573080496219-bb080dd4f877'],
  'fried-chicken': ['1562967914-608f82629710', '1573080496219-bb080dd4f877'],
  'iced-latte': ['1461023058943-07fcbe16d735', photos.coffeeCup],
  lemonade: ['1556679343-c7306c1976bc', photos.juices],
}
export const restaurantPhoto = { 'habesha-kitchen': photos.wats, 'piassa-cafe': photos.jebena, 'lalibela-grill': photos.grill, 'sheger-pizza': photos.pizza }
// A restaurant's picture. A real branch has none of its own yet, so it keeps one from this set
const FOOD = [photos.wats, photos.grill, photos.clayPot, photos.jebena]
export const photoOf = (id) => restaurantPhoto[id] ?? FOOD[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % FOOD.length]

