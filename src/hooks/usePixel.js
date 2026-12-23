import { useCallback } from 'react'

// landing-page fire mỗi action qua ĐỦ 3 loại trigger để test/so sánh (giống landing-page-v2):
//   1. Custom code / SDK  — fire() gọi window.ztrq('track', name, params)
//   2. Event Builder       — ztracker.js tự bắt click trên các buttonId btn-* (webElement)
//   3. GTM                 — fire() push window.dataLayer, container GTM-W8KNGSTL fire Zalo Pixel
// ztracker.js CHỈ do GTM container nạp (tag "Zalo Pixel — Initialize"); không còn SDK init ở
// App.jsx để tránh 2 instance tranh window._ztrk (xem App.jsx). window.ztrq do ztracker của GTM
// cung cấp. Phần dưới lo trigger 1 + 3; trigger 2 là tự động của ztracker.
//
// Theo đúng cách Meta Pixel / TikTok Pixel làm qua GTM (GTM template chính thức của họ đọc thẳng
// từ dataLayer ecommerce chuẩn GA4 thay vì bắt web push riêng 1 schema cho từng vendor): với 9
// event có tên chuẩn GA4 tương đương, dataLayer `event` dùng đúng tên GA4 đó + kèm object
// `ecommerce` lồng nhau — để sau này nếu site thêm GA4/Meta/TikTok, các tag đó dùng chung được
// luôn. 8 event còn lại push thẳng tên gốc Zalo làm `event`.
//
// Field phẳng (content_id, value, currency, quantity, contents...) GIỮ NGUYÊN — tag Zalo Pixel
// chỉ đọc từ các field phẳng này, không đọc `ecommerce` (field đó chỉ để tool khác dùng sau).
const GA4_ECOMMERCE_EVENTS = new Set([
  'ViewContent',
  'AddToCart',
  'AddToWishlist',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'CompleteRegistration',
  'Search',
])

const EVENT_MAP = {
  ViewContent: 'view_item',
  AddToCart: 'add_to_cart',
  AddToWishlist: 'add_to_wishlist',
  InitiateCheckout: 'begin_checkout',
  AddPaymentInfo: 'add_payment_info',
  Purchase: 'purchase',
  Lead: 'generate_lead',
  CompleteRegistration: 'sign_up',
  Search: 'search',
  Contact: 'contact',
  CustomizeProduct: 'customize_product',
  Donate: 'donate',
  FindLocation: 'find_location',
  Schedule: 'schedule',
  StartTrial: 'start_trial',
  SubmitApplication: 'submit_application',
  Subscribe: 'subscribe',
  DownloadBrochure: 'download_brochure',
}

// GTM's dataLayer là 1 model được MERGE qua từng lần push — key không redefine ở lần push sau
// vẫn đọc ra giá trị CŨ từ lần push trước. Reset toàn bộ field về null trước, rồi mới ghi đè
// bằng params thật của event này (tránh Contact đọc nhầm currency/value còn sót của AddToCart).
const PARAM_KEYS = [
  'content_id', 'content_name', 'content_type', 'content_category',
  'currency', 'value', 'price', 'quantity', 'query', 'contents',
]

function buildEcommerce(zaloEventName, params) {
  if (!GA4_ECOMMERCE_EVENTS.has(zaloEventName)) return null
  // contents là chuỗi mã sản phẩm phân cách dấu phẩy ('401,402'), không phải mảng — tách ra để
  // map sang item_id cho ecommerce.items.
  const items = params.contents
    ? params.contents.split(',').map((id) => ({ item_id: id }))
    : params.content_id
      ? [{ item_id: params.content_id, item_name: params.content_name, quantity: params.quantity ?? 1 }]
      : null
  return {
    currency: params.currency ?? null,
    value: params.value ?? null,
    items,
  }
}

export function usePixel() {
  const fire = useCallback((zaloEventName, params = {}) => {
    const ztrqAvailable = typeof window.ztrq === 'function'

    // Trigger 1 — custom code / SDK: đẩy thẳng vào hàng đợi ztracker (do GTM nạp), gửi pixel log
    // độc lập với dataLayer và webElement.
    if (ztrqAvailable) {
      window.ztrq('track', zaloEventName, params)
    }

    // Trigger 3 — GTM: push dataLayer để container GTM-W8KNGSTL fire (Meta/TikTok pattern).
    window.dataLayer = window.dataLayer || []
    const reset = Object.fromEntries(PARAM_KEYS.map((key) => [key, null]))
    const dataLayerPayload = {
      event: EVENT_MAP[zaloEventName] || zaloEventName,
      zp_event_name: zaloEventName,
      ...reset,
      ...params,
      ecommerce: buildEcommerce(zaloEventName, params),
    }
    window.dataLayer.push(dataLayerPayload)

    // DEBUG — log toàn bộ payload mỗi lần pixel fire (xem trên DevTools Console).
    // zaclid/zsrcid: thứ ztracker đọc từ URL/storage để ad serving biết event đến từ ad click nào.
    const url = new URL(window.location.href)
    console.groupCollapsed(`[Pixel] ${zaloEventName} → ${EVENT_MAP[zaloEventName] || zaloEventName}`)
    console.log('params:', params)
    console.log('Trigger 1 — ztrq(track):', ztrqAvailable ? { event: zaloEventName, params } : '(window.ztrq CHƯA sẵn sàng — bỏ qua)')
    console.log('Trigger 3 — dataLayer.push:', dataLayerPayload)
    console.log('attribution:', {
      urlZaclid: url.searchParams.get('zaclid'),
      urlZsrcid: url.searchParams.get('zsrcid'),
      storedZaclid: (() => { try { return localStorage.getItem('_zaclid') } catch { return null } })(),
      sessionZaclid: (() => { try { return sessionStorage.getItem('_zaclid') } catch { return null } })(),
      href: window.location.href,
    })
    console.groupEnd()
  }, [])

  return { fire }
}
