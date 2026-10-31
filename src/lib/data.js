// Demo data only. In production this comes from the backend API, scoped by business and branch.

export const restaurants = [
  {
    id: 'habesha-kitchen',
    name: { en: 'Habesha Kitchen', am: 'ሐበሻ ኪችን' },
    area: { en: 'Bole, Addis Ababa', am: 'ቦሌ፣ አዲስ አበባ' },
    cuisine: { en: 'Ethiopian · Traditional', am: 'ኢትዮጵያዊ · ባህላዊ' },
    tone: 'from-red-700 to-amber-600',
    open: true,
    takeaway: true,
    eta: '25–35',
    rating: 4.7,
    tables: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'],
  },
  {
    id: 'piassa-cafe',
    name: { en: 'Piassa Café', am: 'ፒያሳ ካፌ' },
    area: { en: 'Piassa, Addis Ababa', am: 'ፒያሳ፣ አዲስ አበባ' },
    cuisine: { en: 'Coffee · Pastries · Breakfast', am: 'ቡና · ኬክ · ቁርስ' },
    tone: 'from-amber-800 to-yellow-600',
    open: true,
    takeaway: true,
    eta: '10–15',
    rating: 4.5,
    tables: ['t1', 't2', 't3', 't4'],
  },
  {
    id: 'lalibela-grill',
    name: { en: 'Lalibela Grill', am: 'ላሊበላ ግሪል' },
    area: { en: 'Kazanchis, Addis Ababa', am: 'ካዛንቺስ፣ አዲስ አበባ' },
    cuisine: { en: 'Grill · Tibs · Burgers', am: 'ግሪል · ጥብስ · በርገር' },
    tone: 'from-stone-800 to-red-700',
    open: true,
    takeaway: true,
    eta: '30–45',
    rating: 4.6,
    tables: ['t1', 't2', 't3', 't4', 't5', 't6'],
  },
  {
    id: 'sheger-pizza',
    name: { en: 'Sheger Pizza', am: 'ሸገር ፒዛ' },
    area: { en: 'Sarbet, Addis Ababa', am: 'ሳርቤት፣ አዲስ አበባ' },
    cuisine: { en: 'Pizza · Pasta', am: 'ፒዛ · ፓስታ' },
    tone: 'from-orange-700 to-red-600',
    open: false,
    takeaway: true,
    eta: '35–50',
    rating: 4.3,
    tables: ['t1', 't2', 't3'],
  },
]

export const categories = [
  { id: 'mains', name: { en: 'Mains', am: 'ዋና ምግቦች' } },
  { id: 'fasting', name: { en: 'Fasting', am: 'የጾም' } },
  { id: 'combos', name: { en: 'Combos', am: 'ጥምር' } },
  { id: 'international', name: { en: 'International', am: 'ዓለም አቀፍ' } },
  { id: 'drinks', name: { en: 'Drinks', am: 'መጠጦች' } },
]

// Shared demo menu; each restaurant would have its own branch-level menu.
export const menu = [
  {
    id: 'doro-wat',
    category: 'mains',
    name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' },
    desc: { en: 'Slow-cooked chicken in berbere sauce with a boiled egg, served on injera.', am: 'በበርበሬ የበሰለ ዶሮ ከእንቁላል ጋር፣ በእንጀራ።' },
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
    price: 320,
    available: true,
    upgrades: [{ id: 'extra-injera', name: { en: 'Extra injera', am: 'ተጨማሪ እንጀራ' }, price: 30 }],
  },
  {
    id: 'shiro',
    category: 'fasting',
    name: { en: 'Shiro Tegabino', am: 'ሽሮ ተጋቢኖ' },
    desc: { en: 'Bubbling chickpea stew served in a clay pot.', am: 'በሸክላ ድስት የሚቀርብ የሽምብራ ወጥ።' },
    price: 260,
    available: true,
  },
  {
    id: 'lunch-combo',
    category: 'combos',
    name: { en: 'Lunch Combo', am: 'የምሳ ጥምር' },
    desc: { en: 'Any main with a drink. Upgrade the drink for a small charge.', am: 'ማንኛውም ዋና ምግብ ከመጠጥ ጋር።' },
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
    price: 60,
    available: true,
  },
  {
    id: 'macchiato',
    category: 'drinks',
    name: { en: 'Macchiato', am: 'ማኪያቶ' },
    desc: { en: 'Espresso with steamed milk.', am: 'ኤስፕሬሶ ከወተት ጋር።' },
    price: 70,
    available: true,
  },
  {
    id: 'spris',
    category: 'drinks',
    name: { en: 'Spris juice', am: 'ስፕሪስ ጭማቂ' },
    desc: { en: 'Layered avocado, mango and papaya.', am: 'አቮካዶ፣ ማንጎ እና ፓፓያ።' },
    price: 120,
    available: true,
  },
  // International favourites
  {
    id: 'burger',
    category: 'international',
    name: { en: 'Classic Beef Burger', am: 'ክላሲክ በርገር' },
    desc: { en: 'Grilled beef patty with cheese, lettuce, tomato and pickles in a toasted bun.', am: 'የተጠበሰ የበሬ ሥጋ ከአይብ፣ ሰላጣ፣ ቲማቲም እና ፒክልስ ጋር በዳቦ።' },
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
    price: 380,
    available: true,
  },
  {
    id: 'club-sandwich',
    category: 'international',
    name: { en: 'Club Sandwich', am: 'ክለብ ሳንድዊች' },
    desc: { en: 'Toasted triple-decker with chicken, egg, lettuce, tomato and cheese.', am: 'ባለ ሶስት ደረጃ ሳንድዊች ከዶሮ፣ እንቁላል፣ ሰላጣ፣ ቲማቲም እና አይብ ጋር።' },
    price: 420,
    available: true,
    upgrades: [{ id: 'side-fries', name: { en: 'Side of fries', am: 'የድንች ጥብስ' }, price: 90 }],
  },
  {
    id: 'fried-chicken',
    category: 'international',
    name: { en: 'Crispy Chicken & Fries', am: 'ክሪስፒ ዶሮ ከድንች ጋር' },
    desc: { en: 'Golden fried chicken pieces with fries and a garlic dip.', am: 'የተጠበሰ ዶሮ ከድንች ጥብስ እና የነጭ ሽንኩርት ሶስ ጋር።' },
    price: 520,
    available: true,
  },
  {
    id: 'iced-latte',
    category: 'drinks',
    name: { en: 'Iced Latte', am: 'አይስድ ላቴ' },
    desc: { en: 'Ethiopian espresso over ice with cold milk.', am: 'የኢትዮጵያ ኤስፕሬሶ በበረዶ እና በቀዝቃዛ ወተት።' },
    price: 130,
    available: true,
  },
  {
    id: 'lemonade',
    category: 'drinks',
    name: { en: 'Fresh Lemonade', am: 'ትኩስ ሎሚናት' },
    desc: { en: 'Squeezed lemons with mint, lightly sweet.', am: 'ትኩስ ሎሚ ከናና ጋር።' },
    price: 100,
    available: true,
  },
]

export const findRestaurant = (id) => restaurants.find((r) => r.id === id)

// Kitchen demo tickets
export const initialTickets = [
  { id: 'A-1042', type: 'dinein', table: 'T4', tableId: 't4', status: 'pending', minutes: 1, items: [{ name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' }, qty: 2 }, { name: { en: 'Buna (coffee)', am: 'ቡና' }, qty: 2 }], note: { en: 'One without egg', am: 'አንዱ ያለ እንቁላል' } },
  { id: 'A-1043', type: 'takeaway', table: null, status: 'pending', minutes: 3, items: [{ name: { en: 'Special Tibs', am: 'ስፔሻል ጥብስ' }, qty: 1, option: { en: 'Hot', am: 'ሀይለኛ' } }] },
  { id: 'A-1044', type: 'takeaway', table: null, status: 'pending', minutes: 4, items: [{ name: { en: 'Beyaynetu', am: 'በያይነቱ' }, qty: 3 }, { name: { en: 'Spris juice', am: 'ስፕሪስ ጭማቂ' }, qty: 1 }] },
  { id: 'A-1039', type: 'dinein', table: 'T2', tableId: 't2', status: 'preparing', minutes: 9, items: [{ name: { en: 'Lunch Combo', am: 'የምሳ ጥምር' }, qty: 2, option: { en: 'Tibs', am: 'ጥብስ' } }] },
  { id: 'A-1040', type: 'dinein', table: 'T7', tableId: 't7', status: 'accepted', minutes: 6, items: [{ name: { en: 'Shiro Tegabino', am: 'ሽሮ ተጋቢኖ' }, qty: 1 }, { name: { en: 'Macchiato', am: 'ማኪያቶ' }, qty: 1 }] },
  { id: 'A-1036', type: 'takeaway', table: null, status: 'ready', minutes: 14, items: [{ name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' }, qty: 1 }] },
]

// Cashier demo bills. Items carry price snapshots from when the order was placed.
export const initialBills = [
  {
    id: 'B-2201',
    tableId: 't2',
    label: 'T2',
    items: [
      { id: 'i1', name: { en: 'Lunch Combo (Tibs)', am: 'የምሳ ጥምር (ጥብስ)' }, price: 560 },
      { id: 'i2', name: { en: 'Lunch Combo (Tibs)', am: 'የምሳ ጥምር (ጥብስ)' }, price: 560 },
      { id: 'i3', name: { en: 'Beyaynetu', am: 'በያይነቱ' }, price: 320 },
      { id: 'i4', name: { en: 'Spris juice', am: 'ስፕሪስ ጭማቂ' }, price: 120 },
      { id: 'i5', name: { en: 'Buna (coffee)', am: 'ቡና' }, price: 60 },
    ],
    payments: [],
  },
  {
    id: 'B-2198',
    tableId: 't7',
    label: 'T7',
    items: [
      { id: 'i1', name: { en: 'Shiro Tegabino', am: 'ሽሮ ተጋቢኖ' }, price: 260 },
      { id: 'i2', name: { en: 'Macchiato', am: 'ማኪያቶ' }, price: 70 },
    ],
    payments: [],
  },
  {
    id: 'B-2195',
    label: 'Takeaway A-1036',
    items: [{ id: 'i1', name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' }, price: 450 }],
    payments: [],
  },
]

// More open dine-in bills so the floor plan has a realistic mix of table states
initialBills.push(
  {
    id: 'B-2202',
    tableId: 't4',
    label: 'T4',
    items: [
      { id: 'i1', name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' }, price: 450 },
      { id: 'i2', name: { en: 'Doro Wat', am: 'ዶሮ ወጥ' }, price: 450 },
      { id: 'i3', name: { en: 'Buna (coffee)', am: 'ቡና' }, price: 60 },
      { id: 'i4', name: { en: 'Buna (coffee)', am: 'ቡና' }, price: 60 },
    ],
    payments: [],
  },
  {
    id: 'B-2190',
    tableId: 't5',
    label: 'T5',
    items: [
      { id: 'i1', name: { en: 'Kitfo', am: 'ክትፎ' }, price: 580 },
      { id: 'i2', name: { en: 'Macchiato', am: 'ማኪያቶ' }, price: 70 },
    ],
    payments: [],
  },
)

// Dine-in floor for the demo branch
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

// Kitchen stations: the kinds of work a manager can give each kitchen worker
export const stations = [
  { id: 'hot', name: { en: 'Hot kitchen', am: 'ትኩስ ወጥ ቤት' }, desc: { en: 'Wats, tibs, combos and international', am: 'ወጦች፣ ጥብስ፣ ጥምር እና ዓለም አቀፍ' }, categories: ['mains', 'combos', 'international'] },
  { id: 'fasting', name: { en: 'Fasting dishes', am: 'የጾም ምግቦች' }, desc: { en: 'Shiro, beyaynetu and vegetables', am: 'ሽሮ፣ በያይነቱ እና አትክልት' }, categories: ['fasting'] },
  { id: 'drinks', name: { en: 'Coffee & drinks', am: 'ቡና እና መጠጦች' }, desc: { en: 'Buna, macchiato and juices', am: 'ቡና፣ ማኪያቶ እና ጭማቂ' }, categories: ['drinks'] },
]

// Which station prepares a ticket line, found from the dish name in the current menu
export function stationOf(liveMenu, itemName) {
  const item = liveMenu.find((m) => m.name.en === itemName.en)
  return stations.find((s) => s.categories.includes(item?.category))?.id ?? 'hot'
}

// Ingredients and what each dish is made of. `optional` ingredients can be left out by the guest.
// `low` and `full` are portion counts: at or under `low` it needs restocking, at `full` the shelf is full.
const baseIngredients = [
  { id: 'injera', name: { en: 'Injera', am: 'እንጀራ' }, low: 10 },
  { id: 'chicken', name: { en: 'Chicken', am: 'ዶሮ' }, low: 4 },
  { id: 'egg', name: { en: 'Egg', am: 'እንቁላል' }, low: 4 },
  { id: 'beef', name: { en: 'Beef', am: 'የበሬ ሥጋ' }, low: 5 },
  { id: 'berbere', name: { en: 'Berbere sauce', am: 'የበርበሬ ወጥ' }, low: 8 },
  { id: 'onion', name: { en: 'Onion', am: 'ሽንኩርት' }, low: 8 },
  { id: 'rosemary', name: { en: 'Rosemary', am: 'ሮዝመሪ' }, low: 5 },
  { id: 'green-pepper', name: { en: 'Green pepper', am: 'ቃሪያ' }, low: 5 },
  { id: 'awaze', name: { en: 'Awaze', am: 'አዋዜ' }, low: 4 },
  { id: 'mitmita', name: { en: 'Mitmita', am: 'ሚጥሚጣ' }, low: 4 },
  { id: 'niter-kibbeh', name: { en: 'Niter kibbeh', am: 'ንጥር ቅቤ' }, low: 5 },
  { id: 'ayib', name: { en: 'Ayib (cheese)', am: 'አይብ' }, low: 4 },
  { id: 'gomen', name: { en: 'Gomen (greens)', am: 'ጎመን' }, low: 4 },
  { id: 'shiro', name: { en: 'Shiro', am: 'ሽሮ' }, low: 5 },
  { id: 'lentils', name: { en: 'Lentils (misir)', am: 'ምስር' }, low: 5 },
  { id: 'vegetables', name: { en: 'Vegetables (atkilt)', am: 'አትክልት' }, low: 5 },
  { id: 'tomato', name: { en: 'Tomato salad', am: 'የቲማቲም ሰላጣ' }, low: 4 },
  { id: 'coffee', name: { en: 'Coffee', am: 'ቡና' }, low: 10 },
  { id: 'milk', name: { en: 'Milk', am: 'ወተት' }, low: 5 },
  { id: 'avocado', name: { en: 'Avocado', am: 'አቮካዶ' }, low: 3 },
  { id: 'mango', name: { en: 'Mango', am: 'ማንጎ' }, low: 3 },
  { id: 'papaya', name: { en: 'Papaya', am: 'ፓፓያ' }, low: 3 },
  { id: 'garlic', name: { en: 'Garlic', am: 'ነጭ ሽንኩርት' }, low: 5 },
  { id: 'ginger', name: { en: 'Ginger', am: 'ዝንጅብል' }, low: 5 },
  { id: 'kocho', name: { en: 'Kocho', am: 'ቆጮ' }, low: 4 },
  { id: 'chili', name: { en: 'Fresh chili', am: 'ትኩስ ቃሪያ' }, low: 4 },
  { id: 'bun', name: { en: 'Burger bun', am: 'የበርገር ዳቦ' }, low: 6 },
  { id: 'bread', name: { en: 'Sandwich bread', am: 'የሳንድዊች ዳቦ' }, low: 6 },
  { id: 'dough', name: { en: 'Pizza dough', am: 'የፒዛ ሊጥ' }, low: 4 },
  { id: 'pasta', name: { en: 'Spaghetti', am: 'ፓስታ' }, low: 5 },
  { id: 'cheese', name: { en: 'Cheese', am: 'ቺዝ' }, low: 6 },
  { id: 'lettuce', name: { en: 'Lettuce', am: 'ሰላጣ' }, low: 5 },
  { id: 'sliced-tomato', name: { en: 'Tomato', am: 'ቲማቲም' }, low: 6 },
  { id: 'pickles', name: { en: 'Pickles', am: 'ፒክልስ' }, low: 4 },
  { id: 'basil', name: { en: 'Basil', am: 'በሶብላ' }, low: 4 },
  { id: 'olives', name: { en: 'Olives', am: 'ወይራ' }, low: 4 },
  { id: 'mushrooms', name: { en: 'Mushrooms', am: 'እንጉዳይ' }, low: 4 },
  { id: 'potatoes', name: { en: 'Potatoes (fries)', am: 'ድንች' }, low: 8 },
  { id: 'lemon', name: { en: 'Lemon', am: 'ሎሚ' }, low: 6 },
  { id: 'mint', name: { en: 'Mint', am: 'ናና' }, low: 4 },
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

// Free photos from Unsplash (unsplash.com/license). A restaurant replaces these with its own in the menu editor.
// The all-in-one file carries its photos inside it (window.__GEBETA_PHOTOS), so it works offline
export const photo = (id, w = 640) => globalThis.__GEBETA_PHOTOS?.[id] ?? `https://images.unsplash.com/photo-${id}?w=${w}&q=70&auto=format&fit=crop`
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
  hall: '1776763255189-3c8237aec808',
  terrace: '1773681092966-04cc821c6cea',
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
export const restaurantPhoto = { 'habesha-kitchen': photos.platter, 'piassa-cafe': photos.jebena, 'lalibela-grill': photos.grill, 'sheger-pizza': photos.pizza }
export const areaPhoto = { hall: photos.hall, terrace: photos.terrace }
