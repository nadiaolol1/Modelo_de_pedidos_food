(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.LU_MENU_DATA = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_STORE_CONFIG = {
    name: 'Lu Burguers',
    since: 'Desde 2001',
    subtitle: 'Lanches artesanais feitos na hora',
    whatsapp: '12991117359',
    phoneLandline: '(12) 3642-3203',
    instagram: '@luburguers',
    facebook: '/LuBurguersPinda',
    rating: '5,0',
    reviewCount: 128,
    deliveryTime: '30–50 min',
    pickupTime: '15–25 min',
    deliveryFee: 5,
    promoText: '',
    statusMode: 'open',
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
    { id: 'bebidas', label: 'Bebidas' },
    { id: 'sobremesas', label: 'Sobremesas' },
  ];

  const ADDONS = [
    { id: 'queijo-extra', name: 'Queijo extra', price: 4 },
    { id: 'bacon-extra', name: 'Bacon extra', price: 6 },
    { id: 'ovo-extra', name: 'Ovo', price: 3 },
    { id: 'carne-extra', name: 'Carne extra', price: 9 },
    { id: 'maionese-casa', name: 'Maionese da casa', price: 2 },
    { id: 'sem-cebola', name: 'Sem cebola', price: 0 },
    { id: 'sem-tomate', name: 'Sem tomate', price: 0 },
  ];

  const MENU_ITEMS = [
    // Hot Dog
    {
      id: 'hot-dog',
      category: 'hotdog',
      name: 'Hot Dog',
      description: 'Pão, salsicha, maionese, requeijão, mostarda, ketchup, purê e mais.',
      price: 18,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-dog',
      category: 'hotdog',
      name: 'X Hot Dog',
      description: 'Ingredientes + queijo',
      price: 20,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-egg',
      category: 'hotdog',
      name: 'X Hot Egg',
      description: 'Ingredientes + queijo + ovo',
      price: 21,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-bacon',
      category: 'hotdog',
      name: 'X Hot Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 24,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-hot-tudo',
      category: 'hotdog',
      name: 'X Hot Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 27,
      image: { type: 'img', src: 'img/hotdog.jpg' },
      allowExtras: true,
    },

    // Hambúrguer
    {
      id: 'hamburguer',
      category: 'hamburgueres',
      name: 'Hambúrguer',
      description: 'Pão, carne de hambúrguer (90g), maionese, purê e mais.',
      price: 27,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-salada',
      category: 'hamburgueres',
      name: 'X Salada',
      description: 'Ingredientes + queijo',
      price: 20,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 0%', bg: '#1d1916' },
      featured: true,
      allowExtras: true,
    },
    {
      id: 'x-egg',
      category: 'hamburgueres',
      name: 'X Egg',
      description: 'Ingredientes + queijo + ovo',
      price: 31,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-bacon',
      category: 'hamburgueres',
      name: 'X Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 33,
      image: { type: 'img', src: 'img/xbacon.jpg' },
      featured: true,
      allowExtras: true,
    },
    {
      id: 'x-tudo',
      category: 'hamburgueres',
      name: 'X Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 35,
      image: { type: 'img', src: 'img/hero.jpg' },
      featured: true,
      allowExtras: true,
    },

    // Max
    {
      id: 'max',
      category: 'max',
      name: 'Max',
      description: 'Pão, carne Max (120g), maionese, purê, requeijão, mostarda e mais.',
      price: 35,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-max',
      category: 'max',
      name: 'X Max',
      description: 'Ingredientes + queijo',
      price: 37,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-max-egg',
      category: 'max',
      name: 'X Max Egg',
      description: 'Ingredientes + queijo + ovo',
      price: null,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-max-bacon',
      category: 'max',
      name: 'X Max Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 41,
      image: { type: 'img', src: 'img/xbacon.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-max-tudo',
      category: 'max',
      name: 'X Max Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 43,
      image: { type: 'img', src: 'img/hero.jpg' },
      allowExtras: true,
    },

    // Contra Filé
    {
      id: 'contra-file',
      category: 'contra',
      name: 'Contra Filé',
      description: 'Pão, filé (140g), maionese, purê, requeijão, mostarda e mais.',
      price: 45,
      image: { type: 'img', src: 'img/contra.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-contra-file',
      category: 'contra',
      name: 'X Contra Filé',
      description: 'Ingredientes + queijo',
      price: 47,
      image: { type: 'img', src: 'img/xcontra.jpg' },
      allowExtras: true,
    },

    // Filé de Frango
    {
      id: 'file-de-frango',
      category: 'frango',
      name: 'Filé de Frango',
      description: 'Pão, filé de frango (120g), maionese, purê, requeijão e mais.',
      price: 32,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file',
      category: 'frango',
      name: 'X Filé',
      description: 'Ingredientes + queijo',
      price: 34,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file-egg',
      category: 'frango',
      name: 'X Filé Egg',
      description: 'Ingredientes + queijo + ovo',
      price: 36,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file-bacon',
      category: 'frango',
      name: 'X Filé Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 38,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-file-tudo',
      category: 'frango',
      name: 'X Filé Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: null,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '25% 50%', bg: '#1d1916' },
      allowExtras: true,
    },

    // Carijó
    {
      id: 'carijo',
      category: 'carijo',
      name: 'Carijó',
      description: 'Pão, carijó, maionese, purê, requeijão, mostarda, tomate e mais.',
      price: 32,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo',
      category: 'carijo',
      name: 'X Carijó',
      description: 'Ingredientes + queijo',
      price: 34,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo-egg',
      category: 'carijo',
      name: 'X Carijó Egg',
      description: 'Ingredientes + queijo + ovo',
      price: 36,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo-bacon',
      category: 'carijo',
      name: 'X Carijó Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 38,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-carijo-tudo',
      category: 'carijo',
      name: 'X Carijó Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: null,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '50% 50%', bg: '#1d1916' },
      allowExtras: true,
    },

    // Gourmet
    {
      id: 'gourmet',
      category: 'gourmet',
      name: 'Gourmet',
      description: 'Pão, carne de fraldinha (150g), maionese, purê, requeijão e mais.',
      price: 40,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet',
      category: 'gourmet',
      name: 'X Gourmet',
      description: 'Ingredientes + queijo',
      price: 42,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet-egg',
      category: 'gourmet',
      name: 'X Gourmet Egg',
      description: 'Ingredientes + queijo + ovo',
      price: 44,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 0%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet-bacon',
      category: 'gourmet',
      name: 'X Gourmet Bacon',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: 46,
      image: { type: 'img', src: 'img/xbacon.jpg' },
      allowExtras: true,
    },
    {
      id: 'x-gourmet-tudo',
      category: 'gourmet',
      name: 'X Gourmet Tudo',
      description: 'Ingredientes + queijo + ovo + bacon',
      price: null,
      image: { type: 'img', src: 'img/hero.jpg' },
      allowExtras: true,
    },

    // Kids
    {
      id: 'baby-burger',
      category: 'kids',
      name: 'Baby Burger',
      description: 'Pão, carne de hambúrguer, maionese, purê, requeijão e mais.',
      price: 24,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 50%', bg: '#1d1916' },
      allowExtras: true,
    },
    {
      id: 'x-burguer',
      category: 'kids',
      name: 'X Burguer',
      description: 'Ingredientes + queijo',
      price: 20,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 50%', bg: '#1d1916' },
      allowExtras: true,
    },

    // Porções
    {
      id: 'batata-frita-200g',
      category: 'porcoes',
      name: 'Batata Frita 200g',
      description: 'Porção crocante e quentinha de batata frita.',
      price: 18,
      image: { type: 'img', src: 'img/fritas.jpg' },
      allowExtras: false,
    },
    {
      id: 'batata-frita-queijo',
      category: 'porcoes',
      name: 'Batata Frita 200g com queijo',
      description: 'Batata frita crocante coberta com queijo derretido.',
      price: 22,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '75% 100%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'batata-frita-queijo-bacon',
      category: 'porcoes',
      name: 'Batata Frita 200g com queijo e bacon',
      description: 'Batata frita crocante com queijo derretido e bacon.',
      price: 28,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 100%', bg: '#ffffff' },
      allowExtras: false,
    },

    // Bebidas
    {
      id: 'coca-cola-lata-350ml',
      category: 'bebidas',
      name: 'Coca-Cola Lata 350ml',
      description: 'Refrigerante gelado em lata 350ml.',
      price: 15,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '100% 50%', bg: '#ffffff' },
      allowExtras: false,
    },
    {
      id: 'fanta-laranja-2l',
      category: 'bebidas',
      name: 'Fanta Laranja 2L',
      description: 'Refrigerante gelado garrafa 2 litros.',
      price: 25,
      image: { type: 'sprite', src: 'img/sprite.jpg', pos: '0% 100%', bg: '#ffffff' },
      allowExtras: false,
    },

    // Sobremesas
    {
      id: 'ouro-branco-20g',
      category: 'sobremesas',
      name: 'Ouro Branco 20g',
      description: 'Bombom Ouro Branco 20g.',
      price: 3,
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

  const MENU_MAP = new Map(MENU_ITEMS.map((item) => [item.id, item]));
  const ADDON_MAP = new Map(ADDONS.map((addon) => [addon.id, addon]));

  function digitsOnly(str) {
    return String(str || '').replace(/\D/g, '');
  }

  function sanitizeText(val, maxLen) {
    return String(val || '')
      .trim()
      .slice(0, maxLen);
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
        if (item.notes) {
          line += `\n  📝 ${item.notes}`;
        }
        return line;
      })
      .join('\n');
  }

  function buildConfirmationText(order, config, audience) {
    const items = formatOrderItemsText(order);
    const consultSuffix = order.hasConsultItems ? ' (+ sob consulta)' : '';
    const totalLine =
      order.deliveryMode === 'entrega' && order.deliveryFee > 0
        ? `${formatBRL(order.total)}${consultSuffix} _(com entrega de ${formatBRL(order.deliveryFee)})_`
        : order.deliveryMode === 'retirada'
          ? `${formatBRL(order.total)}${consultSuffix} _(retirada grátis)_`
          : `${formatBRL(order.total)}${consultSuffix}`;

    const whereLine =
      order.deliveryMode === 'entrega'
        ? `📍 *Entrega:* ${order.address}`
        : '🏪 *Retirada na loja* (grátis)';

    let payLine = PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod;
    if (order.paymentMethod === 'dinheiro' && order.changeFor) {
      payLine += ` (troco para ${order.changeFor})`;
    }

    const eta = order.etaMinutes
      ? `${order.etaMinutes} min`
      : order.deliveryMode === 'retirada'
        ? config.pickupTime
        : config.deliveryTime;

    const storeNoteLine = order.storeNote
      ? `\n💬 *Recado da loja:* ${order.storeNote}`
      : '';

    if (audience === 'store') {
      return [
        `🍔 *Oi, ${config.name}!* Acabei de fazer um pedido (${order.code}) 😋`,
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
          `🔥 *Oi, ${name}!* Seu pedido *${order.code}* já foi pra chapa aqui na *${config.name}*! 🍔`,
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
            `🛍️ *Oi, ${name}!* Seu pedido *${order.code}* já está prontinho pra retirada aqui na *${config.name}*! 🍔`,
            '',
            `💰 *Total:* ${formatBRL(order.total)}${consultSuffix} · 💳 ${payLine}${storeNoteLine}`,
            '',
            'Pode vir buscar quentinho! 😋',
          ].join('\n');
        }
        return [
          `🛵 *Oi, ${name}!* Seu pedido *${order.code}* acabou de sair para entrega! 🍔`,
          '',
          `📍 *Endereço:* ${order.address}`,
          `💰 *Total:* ${formatBRL(order.total)}${consultSuffix} · 💳 ${payLine}${storeNoteLine}`,
          '',
          'Já já chega quentinho aí! 🙌',
        ].join('\n');

      case 'concluido':
        return [
          `🍔 *Oi, ${name}!* Seu pedido *${order.code}* foi entregue.`,
          `Muito obrigado por pedir na *${config.name}*! Bom apetite e até a próxima! 🧡`,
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
          `Recebemos seu pedido *${order.code}* aqui na *${config.name}*! 🙌`,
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
      whatsapp: buildWhatsAppData(order, config),
    };
  }

  function buildOrderRecord(input, config, existingOrders) {
    const customerName = sanitizeText(input?.customer?.name, 80);
    const customerPhone = digitsOnly(input?.customer?.phone);

    if (customerName.length < 2) {
      throw new Error('Informe seu nome.');
    }
    if (customerPhone.length < 10 || customerPhone.length > 13) {
      throw new Error('Informe um número de WhatsApp válido com DDD.');
    }

    const deliveryMode =
      input?.deliveryMode === 'retirada' ? 'retirada' : 'entrega';
    const address = sanitizeText(input?.address, 220);
    if (deliveryMode === 'entrega' && address.length < 5) {
      throw new Error('Informe o endereço para entrega.');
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
      throw new Error('Sua sacola está vazia.');
    }

    const items = [];
    let subtotal = 0;
    let hasConsultItems = false;

    for (const rawItem of rawItems) {
      const product = MENU_MAP.get(rawItem.id);
      if (!product) {
        throw new Error('Produto inválido no pedido.');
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
          const addon = ADDON_MAP.get(eid);
          if (addon) {
            extras.push({ id: addon.id, name: addon.name, price: addon.price });
            extrasSum += addon.price;
          }
        }
      }

      const notes = sanitizeText(rawItem.notes, 180);
      let unitPrice = null;
      let lineTotal = 0;
      if (product.price !== null) {
        unitPrice = Math.round((product.price + extrasSum) * 100) / 100;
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
        basePrice: product.price,
        unitPrice,
        lineTotal,
        extras,
        notes,
        image: product.image,
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;
    const deliveryFee =
      deliveryMode === 'entrega' ? Number(config.deliveryFee) || 0 : 0;
    const total = Math.round((subtotal + deliveryFee) * 100) / 100;

    const orders = Array.isArray(existingOrders) ? existingOrders : [];
    const maxNum = orders.reduce((acc, o) => {
      const n = Number(String(o.code || '').replace(/\D/g, '')) || 1000;
      return Math.max(acc, n);
    }, 1000);
    const nextNum = maxNum + 1;
    const activeUnit =
      (config.units || []).find((u) => u.id === config.activeUnitId) ||
      (config.units || [])[0];

    return {
      id: `ord_${Date.now()}_${nextNum}`,
      code: `#LB-${nextNum}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'novo',
      customer: {
        name: customerName,
        phone:
          customerPhone.startsWith('55') && customerPhone.length >= 12
            ? customerPhone.slice(2)
            : customerPhone,
      },
      deliveryMode,
      address,
      unitId: activeUnit ? activeUnit.id : 'principal',
      unitName: activeUnit ? activeUnit.name : config.name,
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
    CATEGORIES,
    ADDONS,
    MENU_ITEMS,
    ORDER_STATUSES,
    PAYMENT_LABELS,
    digitsOnly,
    sanitizeText,
    toBrPhoneIntl,
    formatBRL,
    formatOrderItemsText,
    buildConfirmationText,
    buildWhatsAppData,
    decorateOrder,
    buildOrderRecord,
  };
});
