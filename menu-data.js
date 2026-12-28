(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.LU_MENU_DATA = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_STORE_CONFIG = {
    slug: 'lu-burguers',
    name: 'Lu Burguers',
    since: 'Desde 2001',
    subtitle: 'Lanches artesanais feitos na hora',
    whatsapp: '12991117359',
    phoneLandline: '(12) 3642-3203',
    instagram: '@luburguers',
    facebook: '/LuBurguersPinda',
    city: 'Pindamonhangaba - SP',
    address: 'Pindamonhangaba - SP · Disk (12) 3642-3203',
    logoUrl: 'img/logo_hd.png',
    bannerUrl: 'img/salao.jpg',
    primaryColor: '#e86614',
    rating: '5,0',
    reviewCount: 128,
    prepTimeMode: 'auto',
    manualPrepMinutes: 20,
    deliveryTime: '25–45 min',
    pickupTime: '15–25 min',
    deliveryFee: 5,
    promoText: '',
    statusMode: 'open',
    plan: 'pro',
    active: true,
    activeUnitId: 'principal',
    units: [
      {
        id: 'principal',
        name: 'Pindamonhangaba - SP',
        city: 'Pindamonhangaba - SP',
        address: 'Pindamonhangaba - SP · Disk (12) 3642-3203',
      },
    ],
    hours: [
      { day: 'Segunda', open: '', close: '', closed: true },
      { day: 'Terça', open: '18:00', close: '23:30', closed: false },
      { day: 'Quarta', open: '18:00', close: '23:30', closed: false },
      { day: 'Quinta', open: '18:00', close: '23:30', closed: false },
      { day: 'Sexta', open: '18:00', close: '23:59', closed: false },
      { day: 'Sábado', open: '18:00', close: '23:59', closed: false },
      { day: 'Domingo', open: '18:00', close: '23:00', closed: false },
    ],
  };

  const DEFAULT_STORE_PHOTOS = [
    { url: 'img/salao.jpg', caption: 'Salão interno' },
    { url: 'img/trailer.jpg', caption: 'Trailer & área externa' },
    { url: 'img/geladeiras.jpg', caption: 'Bebidas geladas' },
  ];

  const DEFAULT_DELIVERY_ZONES = [
    {
      id: 'centro',
      name: 'Centro / Região Central',
      neighborhoods: 'Centro, Alto do Cardoso, São Benedito, Boa Vista',
      fee: 5,
      extraMinutes: 10,
      active: true,
    },
    {
      id: 'santana',
      name: 'Santana / Bosque',
      neighborhoods: 'Santana, Bosque da Princesa, Parque das Nações',
      fee: 7,
      extraMinutes: 15,
      active: true,
    },
    {
      id: 'cidade-nova',
      name: 'Cidade Nova / Crispim',
      neighborhoods: 'Cidade Nova, Crispim, Castolira, Mombaça',
      fee: 8,
      extraMinutes: 18,
      active: true,
    },
    {
      id: 'moreira-cesar',
      name: 'Moreira César',
      neighborhoods: 'Moreira César, Vale das Acácias, Mantiqueira',
      fee: 12,
      extraMinutes: 25,
      active: true,
    },
    {
      id: 'arredores',
      name: 'Outros bairros / Arredores',
      neighborhoods: 'Araretama, Feital, Zona Rural próxima',
      fee: 15,
      extraMinutes: 30,
      active: true,
    },
  ];

  const CATEGORIES = [
    { id: 'destaques', label: 'Destaques' },
    { id: 'hotdog', label: 'Hot Dog' },
    { id: 'hamburgueres', label: 'Hambúrguer' },
    { id: 'max', label: 'Max' },
    { id: 'contra', label: 'Contra Filé' },
    { id: 'frango', label: 'Filé de Frango' },
    { id: 'carijo', label: 'Carijó' },
    { id: 'gourmet', label: 'Gourmet' },
    { id: 'kids', label: 'Kids' },
    { id: 'porcoes', label: 'Porções' },
    { id: 'combos', label: 'Combos' },
    { id: 'bebidas', label: 'Bebidas' },
    { id: 'sobremesas', label: 'Sobremesas' },
  ];

  const ADDONS = [
    { id: 'queijo-extra', name: 'Queijo extra', price: 4, available: true },
    { id: 'bacon-extra', name: 'Bacon extra', price: 6, available: true },
    { id: 'ovo-extra', name: 'Ovo', price: 3, available: true },
    { id: 'carne-extra', name: 'Carne extra', price: 9, available: true },
    { id: 'maionese-casa', name: 'Maionese da casa', price: 2, available: true },
    { id: 'sem-cebola', name: 'Sem cebola', price: 0, available: true },
    { id: 'sem-tomate', name: 'Sem tomate', price: 0, available: true },
  ];

  const MENU_ITEMS = [
    // Hot Dog (5)
    {
      id: 'hot-dog',
      category: 'hotdog',
      name: 'Hot Dog',
      description: 'Pão, salsicha, maionese, requeijão, mostarda, ketchup, purê e mais.',
      ingredients: ['Pão', 'Salsicha', 'Maionese', 'Requeijão', 'Mostarda', 'Ketchup', 'Purê', 'Batata palha'],
      price: 18,
      prepTimeMinutes: 12,
      available: true,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-dog',
      category: 'hotdog',
      name: 'X Hot Dog',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Salsicha', 'Queijo', 'Maionese', 'Requeijão', 'Mostarda', 'Ketchup', 'Purê'],
      price: 20,
      prepTimeMinutes: 12,
      available: true,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-egg',
      category: 'hotdog',
      name: 'X Hot Egg',
      description: 'Ingredientes + queijo + ovo',
      ingredients: ['Pão', 'Salsicha', 'Queijo', 'Ovo', 'Maionese', 'Requeijão', 'Mostarda', 'Ketchup', 'Purê'],
      price: 21,
      prepTimeMinutes: 13,
      available: true,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-bacon',
      category: 'hotdog',
      name: 'X Hot Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Salsicha', 'Queijo', 'Ovo', 'Bacon', 'Maionese', 'Requeijão', 'Purê'],
      price: 24,
      prepTimeMinutes: 14,
      available: true,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-tudo',
      category: 'hotdog',
      name: 'X Hot Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Salsicha', 'Queijo', 'Ovo', 'Bacon', 'Presunto', 'Maionese', 'Requeijão', 'Purê'],
      price: 27,
      prepTimeMinutes: 15,
      available: true,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },

    // Hambúrguer (5)
    {
      id: 'hamburguer',
      category: 'hamburgueres',
      name: 'Hambúrguer',
      description: 'Pão, carne de hambúrguer (90g), maionese, purê e mais.',
      ingredients: ['Pão', 'Carne de hambúrguer 90g', 'Maionese', 'Purê', 'Tomate', 'Alface', 'Cebola'],
      price: 27,
      prepTimeMinutes: 15,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-salada',
      category: 'hamburgueres',
      name: 'X Salada',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Carne de hambúrguer 90g', 'Queijo', 'Maionese', 'Purê', 'Alface', 'Tomate'],
      price: 20,
      prepTimeMinutes: 15,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 0%', bg: '#1d1916' },
      featured: true,
      allowExtras: true,
    },
    {
      id: 'x-egg',
      category: 'hamburgueres',
      name: 'X Egg',
      description: 'Ingredientes + queijo + ovo',
      ingredients: ['Pão', 'Carne de hambúrguer 90g', 'Queijo', 'Ovo', 'Maionese', 'Purê', 'Alface', 'Tomate'],
      price: 31,
      prepTimeMinutes: 16,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-bacon',
      category: 'hamburgueres',
      name: 'X Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Carne de hambúrguer 90g', 'Queijo', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Alface', 'Tomate'],
      price: 33,
      prepTimeMinutes: 16,
      available: true,
      image: { type: 'img', src: 'img/xbacon.jpg' },
      featured: true,
      allowExtras: true,
    },
    {
      id: 'x-tudo',
      category: 'hamburgueres',
      name: 'X Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Carne de hambúrguer 90g', 'Queijo', 'Presunto', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Alface', 'Tomate'],
      price: 35,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'img', src: 'img/hero.jpg' },
      featured: true,
      allowExtras: true,
    },

    // Max (5)
    {
      id: 'max',
      category: 'max',
      name: 'Max',
      description: 'Pão, carne Max (120g), maionese, purê, requeijão, mostarda e mais.',
      ingredients: ['Pão', 'Carne Max 120g', 'Maionese', 'Purê', 'Requeijão', 'Mostarda', 'Tomate', 'Alface'],
      price: 35,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-max',
      category: 'max',
      name: 'X Max',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Carne Max 120g', 'Queijo', 'Maionese', 'Purê', 'Requeijão', 'Mostarda', 'Tomate'],
      price: 37,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-max-egg',
      category: 'max',
      name: 'X Max Egg',
      description: 'Ingredientes + queijo + ovo',
      ingredients: ['Pão', 'Carne Max 120g', 'Queijo', 'Ovo', 'Maionese', 'Purê', 'Requeijão', 'Tomate'],
      price: null,
      prepTimeMinutes: 19,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-max-bacon',
      category: 'max',
      name: 'X Max Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Carne Max 120g', 'Queijo', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: 41,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'img', src: 'img/xbacon.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-max-tudo',
      category: 'max',
      name: 'X Max Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Carne Max 120g', 'Queijo', 'Presunto', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: 43,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'img', src: 'img/hero.jpg' },
      allowExtras: true,
    },

    // Contra Filé (2)
    {
      id: 'contra-file',
      category: 'contra',
      name: 'Contra Filé',
      description: 'Pão, filé (140g), maionese, purê, requeijão, mostarda e mais.',
      ingredients: ['Pão', 'Contra filé 140g', 'Maionese', 'Purê', 'Requeijão', 'Mostarda', 'Tomate', 'Cebola'],
      price: 45,
      prepTimeMinutes: 22,
      available: true,
      image: { type: 'img', src: 'img/contra.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-contra-file',
      category: 'contra',
      name: 'X Contra Filé',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Contra filé 140g', 'Queijo', 'Maionese', 'Purê', 'Requeijão', 'Mostarda', 'Tomate', 'Cebola'],
      price: 47,
      prepTimeMinutes: 22,
      available: true,
      image: { type: 'img', src: 'img/xcontra.jpg' },
      allowExtras: true,
    },

    // Filé de Frango (5)
    {
      id: 'file-de-frango',
      category: 'frango',
      name: 'Filé de Frango',
      description: 'Pão, filé de frango (120g), maionese, purê, requeijão e mais.',
      ingredients: ['Pão', 'Filé de frango 120g', 'Maionese', 'Purê', 'Requeijão', 'Alface', 'Tomate'],
      price: 32,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file',
      category: 'frango',
      name: 'X Filé',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Filé de frango 120g', 'Queijo', 'Maionese', 'Purê', 'Requeijão', 'Alface', 'Tomate'],
      price: 34,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file-egg',
      category: 'frango',
      name: 'X Filé Egg',
      description: 'Ingredientes + queijo + ovo',
      ingredients: ['Pão', 'Filé de frango 120g', 'Queijo', 'Ovo', 'Maionese', 'Purê', 'Requeijão', 'Tomate'],
      price: 36,
      prepTimeMinutes: 19,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file-bacon',
      category: 'frango',
      name: 'X Filé Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Filé de frango 120g', 'Queijo', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: 38,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file-tudo',
      category: 'frango',
      name: 'X Filé Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Filé de frango 120g', 'Queijo', 'Presunto', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: null,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },

    // Carijó (5)
    {
      id: 'carijo',
      category: 'carijo',
      name: 'Carijó',
      description: 'Pão, carijó, maionese, purê, requeijão, mostarda, tomate e mais.',
      ingredients: ['Pão', 'Frango carijó', 'Maionese', 'Purê', 'Requeijão', 'Mostarda', 'Tomate', 'Alface'],
      price: 32,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo',
      category: 'carijo',
      name: 'X Carijó',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Frango carijó', 'Queijo', 'Maionese', 'Purê', 'Requeijão', 'Mostarda', 'Tomate'],
      price: 34,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo-egg',
      category: 'carijo',
      name: 'X Carijó Egg',
      description: 'Ingredientes + queijo + ovo',
      ingredients: ['Pão', 'Frango carijó', 'Queijo', 'Ovo', 'Maionese', 'Purê', 'Requeijão', 'Tomate'],
      price: 36,
      prepTimeMinutes: 19,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo-bacon',
      category: 'carijo',
      name: 'X Carijó Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Frango carijó', 'Queijo', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: 38,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo-tudo',
      category: 'carijo',
      name: 'X Carijó Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Frango carijó', 'Queijo', 'Presunto', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: null,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },

    // Gourmet (5)
    {
      id: 'gourmet',
      category: 'gourmet',
      name: 'Gourmet',
      description: 'Pão, carne de fraldinha (150g), maionese, purê, requeijão e mais.',
      ingredients: ['Pão', 'Fraldinha 150g', 'Maionese', 'Purê', 'Requeijão', 'Alface', 'Tomate', 'Cebola'],
      price: 40,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet',
      category: 'gourmet',
      name: 'X Gourmet',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Fraldinha 150g', 'Queijo', 'Maionese', 'Purê', 'Requeijão', 'Alface', 'Tomate'],
      price: 42,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet-egg',
      category: 'gourmet',
      name: 'X Gourmet Egg',
      description: 'Ingredientes + queijo + ovo',
      ingredients: ['Pão', 'Fraldinha 150g', 'Queijo', 'Ovo', 'Maionese', 'Purê', 'Requeijão', 'Tomate'],
      price: 44,
      prepTimeMinutes: 21,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet-bacon',
      category: 'gourmet',
      name: 'X Gourmet Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Fraldinha 150g', 'Queijo', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: 46,
      prepTimeMinutes: 22,
      available: true,
      image: { type: 'img', src: 'img/xbacon.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet-tudo',
      category: 'gourmet',
      name: 'X Gourmet Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      ingredients: ['Pão', 'Fraldinha 150g', 'Queijo', 'Presunto', 'Ovo', 'Bacon', 'Maionese', 'Purê', 'Requeijão'],
      price: null,
      prepTimeMinutes: 22,
      available: true,
      image: { type: 'img', src: 'img/hero.jpg' },
      allowExtras: true,
    },

    // Kids (2)
    {
      id: 'baby-burger',
      category: 'kids',
      name: 'Baby Burger',
      description: 'Pão, carne de hambúrguer, maionese, purê, requeijão e mais.',
      ingredients: ['Pão', 'Carne de hambúrguer', 'Maionese', 'Purê', 'Requeijão'],
      price: 24,
      prepTimeMinutes: 12,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-burguer',
      category: 'kids',
      name: 'X Burguer',
      description: 'Ingredientes + queijo',
      ingredients: ['Pão', 'Carne de hambúrguer', 'Queijo', 'Maionese', 'Purê', 'Requeijão'],
      price: 20,
      prepTimeMinutes: 12,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 50%', bg: '#1d1916' },
      allowExtras: true,
    },

    // Porções (8: 3 existentes + 5 do cardápio físico)
    {
      id: 'batata-frita-200g',
      category: 'porcoes',
      name: 'Batata Frita 200g',
      description: 'Porção crocante e quentinha de batata frita.',
      ingredients: ['Batata frita 200g', 'Sal'],
      price: 18,
      prepTimeMinutes: 15,
      available: true,
      image: { type: 'img', src: 'img/fritas.jpg' },
      allowExtras: false,
    },
    {
      id: 'batata-frita-queijo',
      category: 'porcoes',
      name: 'Batata Frita 200g com queijo',
      description: 'Batata frita crocante coberta com queijo derretido.',
      ingredients: ['Batata frita 200g', 'Queijo derretido'],
      price: 22,
      prepTimeMinutes: 16,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'batata-frita-queijo-bacon',
      category: 'porcoes',
      name: 'Batata Frita 200g com queijo e bacon',
      description: 'Batata frita crocante com queijo derretido e bacon.',
      ingredients: ['Batata frita 200g', 'Queijo derretido', 'Bacon'],
      price: 28,
      prepTimeMinutes: 17,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'fritas-1kg-queijo',
      category: 'porcoes',
      name: 'Fritas 1kg c/ Queijo (350g)',
      description: 'Porção família de batata frita (1kg) coberta com 350g de queijo.',
      ingredients: ['Batata frita 1kg', 'Queijo derretido 350g'],
      price: 50,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'img', src: 'img/fritas.jpg' },
      allowExtras: false,
    },
    {
      id: 'calabresa-600g',
      category: 'porcoes',
      name: 'Calabresa (600g)',
      description: 'Porção de calabresa acebolada na chapa (600g).',
      ingredients: ['Calabresa fatiada 600g', 'Cebola'],
      price: 63,
      prepTimeMinutes: 18,
      available: true,
      image: { type: 'img', src: 'img/contra.jpg' },
      allowExtras: false,
    },
    {
      id: 'calabresa-900g',
      category: 'porcoes',
      name: 'Calabresa (900g)',
      description: 'Porção grande de calabresa acebolada na chapa (900g).',
      ingredients: ['Calabresa fatiada 900g', 'Cebola'],
      price: 71,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'img', src: 'img/contra.jpg' },
      allowExtras: false,
    },
    {
      id: 'contra-file-600g',
      category: 'porcoes',
      name: 'Contra Filé (600g)',
      description: 'Porção de contra filé em tiras acebolado (600g).',
      ingredients: ['Contra filé 600g', 'Cebola'],
      price: 64,
      prepTimeMinutes: 20,
      available: true,
      image: { type: 'img', src: 'img/contra.jpg' },
      allowExtras: false,
    },
    {
      id: 'contra-file-900g',
      category: 'porcoes',
      name: 'Contra Filé (900g)',
      description: 'Porção grande de contra filé em tiras acebolado (900g).',
      ingredients: ['Contra filé 900g', 'Cebola'],
      price: 94,
      prepTimeMinutes: 22,
      available: true,
      image: { type: 'img', src: 'img/xcontra.jpg' },
      allowExtras: false,
    },

    // Combos (3 novos do cardápio físico)
    {
      id: 'combo-calabresa-fritas',
      category: 'combos',
      name: 'Calabresa (600g) c/ Fritas (900g)',
      description: 'Combo para compartilhar: calabresa acebolada 600g + fritas 900g.',
      ingredients: ['Calabresa 600g', 'Cebola', 'Batata frita 900g'],
      price: 80,
      prepTimeMinutes: 25,
      available: true,
      image: { type: 'img', src: 'img/fritas.jpg' },
      allowExtras: false,
    },
    {
      id: 'combo-contra-fritas',
      category: 'combos',
      name: 'Contra Filé (600g) c/ Fritas (900g)',
      description: 'Combo caprichado: contra filé 600g + batata frita 900g.',
      ingredients: ['Contra filé 600g', 'Cebola', 'Batata frita 900g'],
      price: 98,
      prepTimeMinutes: 25,
      available: true,
      image: { type: 'img', src: 'img/contra.jpg' },
      allowExtras: false,
    },
    {
      id: 'combo-contra-calabresa',
      category: 'combos',
      name: 'Contra Filé (600g) c/ Calabresa (600g)',
      description: 'Combo misto na chapa: contra filé 600g + calabresa 600g.',
      ingredients: ['Contra filé 600g', 'Calabresa 600g', 'Cebola'],
      price: 95,
      prepTimeMinutes: 25,
      available: true,
      image: { type: 'img', src: 'img/xcontra.jpg' },
      allowExtras: false,
    },

    // Bebidas (2)
    {
      id: 'coca-cola-lata-350ml',
      category: 'bebidas',
      name: 'Coca-Cola Lata 350ml',
      description: 'Refrigerante gelado em lata 350ml.',
      ingredients: ['Coca-Cola 350ml'],
      price: 15,
      prepTimeMinutes: 3,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 50%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'fanta-laranja-2l',
      category: 'bebidas',
      name: 'Fanta Laranja 2L',
      description: 'Refrigerante gelado garrafa 2 litros.',
      ingredients: ['Fanta Laranja 2L'],
      price: 25,
      prepTimeMinutes: 3,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '0% 100%', bg: '#ffffff' },
      allowExtras: false,
    },

    // Sobremesas (4: 1 existente + 3 do cardápio físico)
    {
      id: 'ouro-branco-20g',
      category: 'sobremesas',
      name: 'Ouro Branco 20g',
      description: 'Bombom Ouro Branco 20g.',
      ingredients: ['Bombom Ouro Branco 20g'],
      price: 3,
      prepTimeMinutes: 2,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'petit-gateau',
      category: 'sobremesas',
      name: 'Petit Gateau',
      description: 'Sobremesa congelada de chocolate com casquinha macia.',
      ingredients: ['Bolo petit gateau'],
      price: 18,
      prepTimeMinutes: 8,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'torta-congelada',
      category: 'sobremesas',
      name: 'Torta',
      description: 'Fatia de torta doce congelada.',
      ingredients: ['Torta doce'],
      price: 12,
      prepTimeMinutes: 5,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'bombom-congelado',
      category: 'sobremesas',
      name: 'Bombom',
      description: 'Bombom gelado artesanal.',
      ingredients: ['Bombom gelado'],
      price: 12,
      prepTimeMinutes: 4,
      available: true,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
  ];

  const ORDER_STATUSES = {
    novo: { label: 'Novo', tone: 'warn' },
    confirmado: { label: 'Confirmado', tone: 'info' },
    preparando: { label: 'Em preparo', tone: 'brand' },
    saiu: { label: 'Saiu para entrega', tone: 'info' },
    concluido: { label: 'Concluído', tone: 'ok' },
    cancelado: { label: 'Cancelado', tone: 'err' },
  };

  const PAYMENT_LABELS = {
    pix: 'Pix',
    cartao: 'Cartão',
    dinheiro: 'Dinheiro',
  };

  const DEFAULT_MENU_MAP = new Map(MENU_ITEMS.map((item) => [item.id, item]));
  const DEFAULT_ADDON_MAP = new Map(ADDONS.map((addon) => [addon.id, addon]));

  function digitsOnly(str) {
    return String(str || '').replace(/\D/g, '');
  }

  function normalizeBrPhone(raw) {
    const d = digitsOnly(raw);
    if (!d) return '';
    if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
      return d.slice(2);
    }
    return d;
  }

  function formatBrPhone(raw) {
    const d = normalizeBrPhone(raw).slice(0, 11);
    if (!d) return '';
    if (d.length <= 2) return `(${d}`;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  function normalizeBrCep(raw) {
    return digitsOnly(raw).slice(0, 8);
  }

  function formatBrCep(raw) {
    const d = normalizeBrCep(raw);
    if (!d) return '';
    if (d.length <= 5) return d;
    return `${d.slice(0, 5)}-${d.slice(5)}`;
  }

  function normalizeLookupText(val) {
    return String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function composeAddressFromCep(info, number, complement) {
    if (!info || typeof info !== 'object') return '';
    const street = sanitizeText(info.street, 120);
    const num = sanitizeText(number, 20);
    const comp = sanitizeText(
      complement !== undefined ? complement : info.complement,
      60
    );
    const neighborhood = sanitizeText(info.neighborhood, 80);
    const city = sanitizeText(info.city, 80);
    const state = sanitizeText(info.state, 2).toUpperCase();
    const cep = formatBrCep(info.cep);

    const parts = [];
    if (street) {
      let streetLine = street;
      if (num) streetLine += `, ${num}`;
      if (comp) streetLine += ` (${comp})`;
      parts.push(streetLine);
    } else if (num || comp) {
      parts.push([num, comp ? `(${comp})` : ''].filter(Boolean).join(' '));
    }

    const cityState = city && state ? `${city} - ${state}` : city || state;
    const regionLine = [neighborhood, cityState].filter(Boolean).join(', ');
    if (regionLine) parts.push(regionLine);

    let out = parts.join(' - ');
    if (cep) out = out ? `${out} (CEP ${cep})` : `CEP ${cep}`;
    return out.slice(0, 220);
  }

  const PINDA_CEP_PREFIX_MAP = {
    '12400': 'Centro',
    '12401': 'Santana',
    '12402': 'Alto do Cardoso',
    '12403': 'Boa Vista',
    '12405': 'São Benedito',
    '12410': 'Centro',
    '12411': 'Crispim',
    '12412': 'Cidade Nova',
    '12414': 'Mombaça',
    '12415': 'Castolira',
    '12420': 'Bosque da Princesa',
    '12421': 'Araretama',
    '12422': 'Feital',
    '12423': 'Araretama',
    '12424': 'Cidade Nova',
    '12425': 'Feital',
    '12440': 'Moreira César',
    '12441': 'Moreira César',
    '12442': 'Vale das Acácias',
    '12443': 'Moreira César',
    '12444': 'Vale das Acácias',
    '12445': 'Moreira César',
    '12446': 'Moreira César',
  };

  const GENERIC_ZONE_TOKENS = new Set([
    'outros',
    'outros bairros',
    'arredores',
    'zona rural proxima',
    'regiao central',
  ]);

  function matchZoneByToken(list, normalizedTarget) {
    if (!normalizedTarget || normalizedTarget.length < 3) return null;
    for (const z of list) {
      const tokens = String(z.neighborhoods || '')
        .split(/[,;/]+/)
        .map(normalizeLookupText)
        .filter(Boolean);
      const nameParts = String(z.name || '')
        .split(/[/,;-]+/)
        .map(normalizeLookupText)
        .filter(Boolean);
      const nameNorm = normalizeLookupText(z.name);
      const candidates = [...tokens, ...nameParts, nameNorm].filter(
        (c) => c.length >= 3
      );
      if (
        candidates.some(
          (c) =>
            c === normalizedTarget ||
            normalizedTarget.includes(c) ||
            c.includes(normalizedTarget)
        )
      ) {
        return z;
      }
    }
    return null;
  }

  function matchDeliveryZoneByAddress(zones, addrInfo) {
    const list = Array.isArray(zones)
      ? zones.filter((z) => z && z.active !== false)
      : [];
    if (!list.length || !addrInfo) return null;

    const info =
      typeof addrInfo === 'string' ? { address: addrInfo } : addrInfo;
    const neighborhoodNorm = normalizeLookupText(info.neighborhood);
    const addressStr = String(info.address || '');
    const addressNorm = normalizeLookupText(addressStr);
    const cityNorm = normalizeLookupText(info.city);

    // a) Direct neighborhood match
    if (neighborhoodNorm) {
      const byHood = matchZoneByToken(list, neighborhoodNorm);
      if (byHood) return byHood;
    }

    // b) CEP prefix fallback for Pindamonhangaba districts/sub-neighborhoods
    let cepDigits = normalizeBrCep(info.cep);
    if (cepDigits.length !== 8 && addressStr) {
      const m = /\b(\d{5})-?(\d{3})\b/.exec(addressStr);
      if (m) cepDigits = m[1] + m[2];
    }
    if (
      cepDigits.length === 8 &&
      (!cityNorm || cityNorm.includes('pindamonhangaba'))
    ) {
      const prefixHood = PINDA_CEP_PREFIX_MAP[cepDigits.slice(0, 5)];
      if (prefixHood) {
        const byPrefix = matchZoneByToken(list, normalizeLookupText(prefixHood));
        if (byPrefix) return byPrefix;
      }
    }

    // c) Longest specific neighborhood token inside free-form address
    if (addressNorm) {
      let bestZone = null;
      let bestLen = 0;
      for (const z of list) {
        const tokens = String(z.neighborhoods || '')
          .split(/[,;/]+/)
          .map(normalizeLookupText)
          .filter(Boolean);
        const nameParts = String(z.name || '')
          .split(/[/,;-]+/)
          .map(normalizeLookupText)
          .filter(Boolean);
        for (const tok of [...tokens, ...nameParts]) {
          if (tok.length < 3 || GENERIC_ZONE_TOKENS.has(tok)) continue;
          const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`);
          if (re.test(addressNorm) && tok.length > bestLen) {
            bestLen = tok.length;
            bestZone = z;
          }
        }
      }
      if (bestZone) return bestZone;
    }

    return null;
  }

  function resolveDeliveryZoneForAddress(zones, addrInfo, options = {}) {
    const list = Array.isArray(zones)
      ? zones.filter((z) => z && z.active !== false)
      : [];
    if (!list.length) return null;
    const matched = matchDeliveryZoneByAddress(list, addrInfo);
    if (matched) return matched;
    if (options && options.allowFallback) {
      return (
        list.find(
          (z) =>
            z.id === 'arredores' ||
            /\b(outros|arredores)\b/i.test(String(z.name || ''))
        ) || null
      );
    }
    return null;
  }

  function sanitizeText(val, maxLen) {
    return String(val == null ? '' : val)
      .trim()
      .slice(0, maxLen);
  }

  function slugify(val) {
    return String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  }

  function isSafeImageUrl(url) {
    const s = String(url || '').trim();
    if (!s) return false;
    if (/^javascript:/i.test(s) || /^data:image\/svg/i.test(s)) return false;
    if (/^(img|uploads)\/[a-zA-Z0-9._\-\/]+$/.test(s) && !s.includes('..')) {
      return true;
    }
    if (/^\/uploads\/[a-zA-Z0-9._\-]+$/.test(s)) {
      return true;
    }
    if (/^https:\/\/[^\s"'<>]+$/i.test(s)) {
      return true;
    }
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
      return true;
    }
    return false;
  }

  function toBrPhoneIntl(raw) {
    const d = digitsOnly(raw);
    if (!d) return '';
    if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
    if (d.length === 10 || d.length === 11) return '55' + d;
    return '';
  }

  function formatBRL(value) {
    const num = Number(value) || 0;
    return 'R$ ' + num.toFixed(2).replace('.', ',');
  }

  function parseMinutes(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  function isStoreOpenAt(config, dateObj) {
    if (!config) return false;
    if (config.statusMode === 'open') return true;
    if (config.statusMode === 'closed') return false;
    const hours = Array.isArray(config.hours) ? config.hours : [];
    if (hours.length !== 7) return false;

    const now = dateObj instanceof Date ? dateObj : new Date();
    // JS getDay(): Sun=0 -> hours[6], Mon=1 -> hours[0] ... Sat=6 -> hours[5]
    const todayIdx = now.getDay() === 0 ? 6 : now.getDay() - 1;
    const prevIdx = todayIdx === 0 ? 6 : todayIdx - 1;
    const curMin = now.getHours() * 60 + now.getMinutes();

    const today = hours[todayIdx];
    if (today && !today.closed) {
      const o = parseMinutes(today.open);
      const c = parseMinutes(today.close);
      if (o !== null && c !== null) {
        if (c >= o) {
          if (curMin >= o && curMin <= c) return true;
        } else {
          // Crosses midnight (e.g., 18:00 - 01:00)
          if (curMin >= o) return true;
        }
      }
    }

    // Check yesterday's overnight shift
    const prev = hours[prevIdx];
    if (prev && !prev.closed) {
      const po = parseMinutes(prev.open);
      const pc = parseMinutes(prev.close);
      if (po !== null && pc !== null && pc < po) {
        if (curMin <= pc) return true;
      }
    }

    return false;
  }

  function computeStorePrepStats(products, storeConfig) {
    const list = Array.isArray(products) ? products : [];
    const activeWithPrep = list.filter(
      (p) => p && p.available !== false && Number(p.prepTimeMinutes) > 0
    );
    const avgPrepMinutes =
      activeWithPrep.length > 0
        ? Math.round(
            activeWithPrep.reduce((sum, p) => sum + Number(p.prepTimeMinutes), 0) /
              activeWithPrep.length
          )
        : 20;
    const mode =
      storeConfig && storeConfig.prepTimeMode === 'manual' ? 'manual' : 'auto';
    const manualVal = Math.max(
      1,
      Math.min(180, Math.round(Number(storeConfig?.manualPrepMinutes) || 20))
    );
    const effectivePrepMinutes = mode === 'manual' ? manualVal : avgPrepMinutes;

    const pickupMin = Math.max(5, effectivePrepMinutes - 3);
    const pickupMax = effectivePrepMinutes + 7;
    const deliveryMin = Math.max(10, effectivePrepMinutes + 10);
    const deliveryMax = effectivePrepMinutes + 25;

    return {
      avgPrepMinutes,
      effectivePrepMinutes,
      prepTimeMode: mode,
      pickupTimeLabel: `${pickupMin}–${pickupMax} min`,
      deliveryTimeLabel: `${deliveryMin}–${deliveryMax} min`,
      sampledCount: activeWithPrep.length,
    };
  }

  function formatOrderItemsText(order) {
    return (order.items || [])
      .map((item) => {
        const unitKnown = item.unitPrice !== null && item.unitPrice !== undefined;
        const linePrice = unitKnown ? formatBRL(item.lineTotal) : 'Sob consulta';
        let line = `• ${item.qty}x ${item.name} (${linePrice})`;
        if (Array.isArray(item.extras) && item.extras.length > 0) {
          const extraNames = item.extras.map((e) => e.name).join(', ');
          line += `\n  ➕ ${extraNames}`;
        }
        if (
          Array.isArray(item.removedIngredients) &&
          item.removedIngredients.length > 0
        ) {
          line += `\n  ➖ Sem ${item.removedIngredients.join(', ')}`;
        }
        if (item.notes) {
          line += `\n  📝 ${item.notes}`;
        }
        return line;
      })
      .join('\n');
  }

  function buildConfirmationText(order, config, audience) {
    const cfg = config || DEFAULT_STORE_CONFIG;
    const items = formatOrderItemsText(order);
    const consultSuffix = order.hasConsultItems ? ' (+ sob consulta)' : '';
    const totalLine =
      order.deliveryMode === 'entrega' && order.deliveryFee > 0
        ? `${formatBRL(order.total)}${consultSuffix} _(com entrega de ${formatBRL(order.deliveryFee)})_`
        : order.deliveryMode === 'retirada'
          ? `${formatBRL(order.total)}${consultSuffix} _(retirada grátis)_`
          : `${formatBRL(order.total)}${consultSuffix}`;

    const zoneSuffix = order.deliveryZoneName
      ? ` (${order.deliveryZoneName})`
      : '';
    const whereLine =
      order.deliveryMode === 'entrega'
        ? `📍 *Entrega:* ${order.address}${zoneSuffix}`
        : '🏪 *Retirada na loja* (grátis)';

    let payLine = PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod;
    if (order.paymentMethod === 'dinheiro' && order.changeFor) {
      payLine += ` (troco para ${order.changeFor})`;
    }

    const eta = order.etaMinutes
      ? `${order.etaMinutes} min`
      : order.deliveryMode === 'retirada'
        ? cfg.pickupTime
        : cfg.deliveryTime;

    const storeNoteLine = order.storeNote
      ? `\n💬 *Recado da loja:* ${order.storeNote}`
      : '';

    if (audience === 'store') {
      return [
        `🍔 *Oi, ${cfg.name}!* Acabei de fazer um pedido (${order.code}) 😋`,
        '',
        `👤 *Nome:* ${order.customer.name}`,
        '',
        '🛍️ *Meu pedido:*',
        items,
        '',
        `💰 *Total:* ${totalLine}`,
        whereLine,
        `💳 *Pagamento:* ${payLine}${storeNoteLine}`,
        '',
        'Pode confirmar pra mim? 😊',
      ].join('\n');
    }

    const name = order.customer.name;
    switch (order.status) {
      case 'confirmado':
        return [
          `✅ *Oi, ${name}! Pedido ${order.code} confirmado!* 🍔`,
          '',
          '🛍️ *Seu pedido:*',
          items,
          '',
          `💰 *Total:* ${totalLine}`,
          whereLine,
          `💳 *Pagamento:* ${payLine}`,
          `⏱️ *Previsão:* ${eta}${storeNoteLine}`,
          '',
          'Já estamos preparando tudo fresquinho pra você! Qualquer coisa é só chamar aqui 😊',
        ].join('\n');

      case 'preparando':
        return [
          `🔥 *Oi, ${name}!* Seu pedido *${order.code}* já foi pra chapa aqui na *${cfg.name}*! 🍔`,
          '',
          '🛍️ *Seu pedido:*',
          items,
          '',
          `💰 *Total:* ${totalLine}`,
          `⏱️ *Previsão:* ${eta}${storeNoteLine}`,
          '',
          'Logo mais fica prontinho! 😋',
        ].join('\n');

      case 'saiu':
        if (order.deliveryMode === 'retirada') {
          return [
            `🛍️ *Oi, ${name}!* Seu pedido *${order.code}* já está prontinho pra retirada aqui na *${cfg.name}*! 🍔`,
            '',
            `💰 *Total:* ${formatBRL(order.total)}${consultSuffix} · 💳 ${payLine}${storeNoteLine}`,
            '',
            'Pode vir buscar quentinho! 😋',
          ].join('\n');
        }
        return [
          `🛵 *Oi, ${name}!* Seu pedido *${order.code}* acabou de sair para entrega! 🍔`,
          '',
          `📍 *Endereço:* ${order.address}${zoneSuffix}`,
          `💰 *Total:* ${formatBRL(order.total)}${consultSuffix} · 💳 ${payLine}${storeNoteLine}`,
          '',
          'Já já chega quentinho aí! 🙌',
        ].join('\n');

      case 'concluido':
        return [
          `🍔 *Oi, ${name}!* Seu pedido *${order.code}* foi entregue.`,
          `Muito obrigado por pedir na *${cfg.name}*! Bom apetite e até a próxima! 🧡`,
        ].join('\n');

      case 'cancelado':
        return [
          `Oi, *${name}* 😔 Infelizmente precisamos cancelar o pedido *${order.code}*.`,
          'Se quiser refazer ou tirar alguma dúvida, é só chamar a gente por aqui! 🍔',
        ].join('\n');

      case 'novo':
      default:
        return [
          `🍔 *Oi, ${name}!* Tudo bem?`,
          `Recebemos seu pedido *${order.code}* aqui na *${cfg.name}*! 🙌`,
          '',
          '🛍️ *Seu pedido:*',
          items,
          '',
          `💰 *Total:* ${totalLine}`,
          whereLine,
          `💳 *Pagamento:* ${payLine}`,
          `⏱️ *Previsão:* ${eta}${storeNoteLine}`,
          '',
          'Tá tudo certinho? É só confirmar aqui pra gente já mandar pra chapa! 🔥',
        ].join('\n');
    }
  }

  function buildWhatsAppData(order, config) {
    const confirmationText = buildConfirmationText(order, config, 'customer');
    const storeText = buildConfirmationText(order, config, 'store');
    const customerPhone = toBrPhoneIntl(order.customer.phone);
    const storePhone = toBrPhoneIntl(config.whatsapp);

    return {
      confirmationText,
      storeText,
      storeToCustomerUrl: customerPhone
        ? `https://wa.me/${customerPhone}?text=${encodeURIComponent(confirmationText)}`
        : '',
      customerToStoreUrl: storePhone
        ? `https://wa.me/${storePhone}?text=${encodeURIComponent(storeText)}`
        : '',
      hasStoreWhatsapp: Boolean(storePhone),
    };
  }

  function decorateOrder(order, config) {
    return {
      ...order,
      whatsapp: buildWhatsAppData(order, config || DEFAULT_STORE_CONFIG),
    };
  }

  function toMap(maybeMapOrList) {
    if (maybeMapOrList instanceof Map) return maybeMapOrList;
    if (Array.isArray(maybeMapOrList)) {
      return new Map(maybeMapOrList.map((item) => [item.id, item]));
    }
    return null;
  }

  function buildOrderRecord(
    input,
    config,
    catalogArg,
    addonArg,
    zonesArg,
    nextOrderNumberArg
  ) {
    const badReq = (msg) => Object.assign(new Error(msg), { status: 400 });
    const cfg = config || DEFAULT_STORE_CONFIG;
    let catalogMap = DEFAULT_MENU_MAP;
    let addonMap = DEFAULT_ADDON_MAP;
    let zonesList = [];
    let nextNum = null;

    // Backward compatible: if 3rd arg looks like an orders array (legacy signature)
    if (
      Array.isArray(catalogArg) &&
      addonArg === undefined &&
      catalogArg.length > 0 &&
      catalogArg[0] &&
      catalogArg[0].code
    ) {
      const maxNum = catalogArg.reduce((acc, o) => {
        const n = Number(String(o.code || '').replace(/\D/g, '')) || 1000;
        return Math.max(acc, n);
      }, 1000);
      nextNum = maxNum + 1;
    } else if (catalogArg !== undefined) {
      const parsed = toMap(catalogArg);
      if (parsed) catalogMap = parsed;
    }
    if (addonArg !== undefined) {
      const parsed = toMap(addonArg);
      if (parsed) addonMap = parsed;
    }
    if (Array.isArray(zonesArg)) {
      zonesList = zonesArg;
    }
    if (Number.isFinite(Number(nextOrderNumberArg)) && Number(nextOrderNumberArg) > 0) {
      nextNum = Math.floor(Number(nextOrderNumberArg));
    }
    if (nextNum === null) {
      nextNum = 1001;
    }

    const customerName = sanitizeText(input?.customer?.name, 80);
    const rawPhone = normalizeBrPhone(input?.customer?.phone);

    if (customerName.length < 2) {
      throw badReq('Informe seu nome.');
    }
    if (rawPhone.length < 10 || rawPhone.length > 11) {
      throw badReq('Informe um número de WhatsApp válido com DDD.');
    }

    const deliveryMode =
      input?.deliveryMode === 'retirada' ? 'retirada' : 'entrega';
    const address = sanitizeText(input?.address, 220);
    if (deliveryMode === 'entrega' && address.length < 5) {
      throw badReq('Informe o endereço para entrega.');
    }

    let deliveryZoneId = '';
    let deliveryZoneName = '';
    let deliveryFee = 0;

    if (deliveryMode === 'entrega') {
      const activeZones = zonesList.filter((z) => z && z.active !== false);
      const requestedZoneId = sanitizeText(input?.deliveryZoneId, 80);
      if (activeZones.length > 0) {
        const autoMatched = matchDeliveryZoneByAddress(activeZones, {
          address,
          cep: input?.cep,
          neighborhood: input?.neighborhood,
        });
        let matchedZone = autoMatched;
        if (!matchedZone && requestedZoneId) {
          matchedZone = activeZones.find((z) => z.id === requestedZoneId) || null;
          if (!matchedZone) {
            throw badReq('Região de entrega inválida ou indisponível.');
          }
        }
        if (!matchedZone) {
          matchedZone = resolveDeliveryZoneForAddress(
            activeZones,
            { address, cep: input?.cep },
            { allowFallback: true }
          );
        }
        if (matchedZone) {
          deliveryZoneId = matchedZone.id;
          deliveryZoneName = matchedZone.name;
          deliveryFee = Math.max(0, Number(matchedZone.fee) || 0);
        } else {
          deliveryFee = Math.max(0, Number(cfg.deliveryFee) || 0);
        }
      } else {
        deliveryFee = Math.max(0, Number(cfg.deliveryFee) || 0);
      }
    }

    const paymentMethod = ['pix', 'cartao', 'dinheiro'].includes(
      input?.paymentMethod
    )
      ? input.paymentMethod
      : 'pix';
    const changeFor =
      paymentMethod === 'dinheiro' ? sanitizeText(input?.changeFor, 30) : '';

    const rawItems = Array.isArray(input?.items) ? input.items : [];
    if (rawItems.length === 0) {
      throw badReq('Sua sacola está vazia.');
    }

    const items = [];
    let subtotal = 0;
    let hasConsultItems = false;

    for (const rawItem of rawItems) {
      const product = catalogMap.get(rawItem.id);
      if (!product) {
        throw badReq('Produto inválido no pedido.');
      }
      if (product.available === false) {
        throw badReq(`O item "${product.name}" está esgotado no momento.`);
      }
      const qty = Math.max(1, Math.min(50, Math.floor(Number(rawItem.qty) || 1)));
      const extraIds = Array.isArray(rawItem.extraIds) ? rawItem.extraIds : [];
      const extras = [];
      let extrasSum = 0;

      if (product.allowExtras) {
        const seen = new Set();
        for (const eid of extraIds) {
          if (seen.has(eid)) continue;
          seen.add(eid);
          const addon = addonMap.get(eid);
          if (addon && addon.available !== false) {
            extras.push({ id: addon.id, name: addon.name, price: addon.price });
            extrasSum += Number(addon.price) || 0;
          }
        }
      }

      const rawRemoved = Array.isArray(rawItem.removedIngredients)
        ? rawItem.removedIngredients
        : [];
      const allowedIngredients = new Set(
        Array.isArray(product.ingredients)
          ? product.ingredients.map((i) => String(i).trim().toLowerCase())
          : []
      );
      const removedIngredients = [];
      const seenRem = new Set();
      for (const rem of rawRemoved) {
        const clean = sanitizeText(rem, 60);
        const key = clean.toLowerCase();
        if (!clean || seenRem.has(key)) continue;
        if (allowedIngredients.size === 0 || allowedIngredients.has(key)) {
          seenRem.add(key);
          removedIngredients.push(clean);
        }
      }

      const notes = sanitizeText(rawItem.notes, 180);
      let unitPrice = null;
      let lineTotal = 0;
      const basePrice =
        product.price !== null && product.price !== undefined
          ? Number(product.price)
          : null;

      if (basePrice !== null && Number.isFinite(basePrice)) {
        unitPrice = Math.round((basePrice + extrasSum) * 100) / 100;
        lineTotal = Math.round(unitPrice * qty * 100) / 100;
        subtotal += lineTotal;
      } else {
        hasConsultItems = true;
        if (extrasSum > 0) {
          lineTotal = Math.round(extrasSum * qty * 100) / 100;
          subtotal += lineTotal;
        }
      }

      items.push({
        id: product.id,
        name: product.name,
        qty,
        basePrice,
        unitPrice,
        lineTotal,
        extras,
        removedIngredients,
        notes,
        image: product.image || { type: 'img', src: 'img/hero.jpg' },
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;
    deliveryFee = Math.round(deliveryFee * 100) / 100;
    const total = Math.round((subtotal + deliveryFee) * 100) / 100;

    const nowIso = new Date().toISOString();
    const activeUnit =
      (cfg.units || []).find((u) => u.id === cfg.activeUnitId) ||
      (cfg.units || [])[0];

    return {
      id: `ord_${Date.now()}_${nextNum}_${Math.random().toString(36).slice(2, 6)}`,
      orderNumber: nextNum,
      code: `#LB-${nextNum}`,
      createdAt: nowIso,
      updatedAt: nowIso,
      status: 'novo',
      customer: {
        name: customerName,
        phone: rawPhone,
      },
      deliveryMode,
      deliveryZoneId,
      deliveryZoneName,
      address,
      unitId: activeUnit ? activeUnit.id : 'principal',
      unitName: activeUnit ? activeUnit.name : cfg.name,
      paymentMethod,
      changeFor,
      items,
      subtotal,
      deliveryFee,
      total,
      hasConsultItems,
      etaMinutes: '',
      storeNote: '',
    };
  }

  return {
    DEFAULT_STORE_CONFIG,
    DEFAULT_STORE_PHOTOS,
    DEFAULT_DELIVERY_ZONES,
    CATEGORIES,
    ADDONS,
    MENU_ITEMS,
    ORDER_STATUSES,
    PAYMENT_LABELS,
    digitsOnly,
    normalizeBrPhone,
    formatBrPhone,
    normalizeBrCep,
    formatBrCep,
    composeAddressFromCep,
    PINDA_CEP_PREFIX_MAP,
    matchDeliveryZoneByAddress,
    resolveDeliveryZoneForAddress,
    sanitizeText,
    slugify,
    isSafeImageUrl,
    toBrPhoneIntl,
    formatBRL,
    isStoreOpenAt,
    computeStorePrepStats,
    formatOrderItemsText,
    buildConfirmationText,
    buildWhatsAppData,
    decorateOrder,
    buildOrderRecord,
  };
});
