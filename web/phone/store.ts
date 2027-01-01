import { bindDialog, byId, type PhoneHost, type PhoneView } from './host'
import { productDescription } from '../shopDescriptions'

export function bindStore(host: PhoneHost, signal: AbortSignal) {
  const shop = byId('shop-controls')
  const slots = byId('slot-controls')
  const dialog = bindDialog('buy-dialog', signal, 'cancel-buy')
  const confirm = byId('confirm-buy') as HTMLButtonElement
  const play = byId('play-slots') as HTMLButtonElement
  const leave = byId('leave-shop') as HTMLButtonElement
  const swap = byId('swap-dwarf') as HTMLButtonElement
  const dwarf = byId('shop-dwarf') as HTMLButtonElement
  const inventory = host.inventory

  function offer(index: number) {
    const item = inventory.stock[index]
    if (!item || !host.shop()?.ready || dialog.open) return
    byId('buy-title').textContent = item.title
    byId('buy-description').textContent = productDescription(item.name)
    confirm.disabled = item.price > inventory.score
    byId('buy-cost').textContent = confirm.disabled
      ? 'You need ' + (item.price - inventory.score) + ' more points.'
      : item.price + ' points'
    confirm.onclick = () => {
      if (inventory.stock[index] !== item) return
      host.shop()?.choose(index + 1)
      if (inventory.stock[index] === item) {
        byId('buy-cost').textContent = 'Your belt is full.'
        confirm.disabled = true
        return
      }
      dialog.close()
    }
    dialog.showModal()
  }
  signal.addEventListener('abort', () => { confirm.onclick = null }, { once: true })
  const shelves = Array.from({ length: 6 }, (_, index) => {
    const button = document.createElement('button')
    button.addEventListener('click', () => offer(index), { signal })
    return button
  })
  byId('shop-stock').replaceChildren(...shelves)
  play.addEventListener('click', () => host.shop()?.choose(0), { signal })
  for (const button of [swap, dwarf])
    button.addEventListener('click', () => host.shop()?.key('KeyC', false), { signal })
  leave.addEventListener('click', () => host.shop()?.key('Escape', false), { signal })

  const amounts = Array.from({ length: 5 }, () => document.createElement('button'))
  byId('bet-amounts').replaceChildren(...amounts)
  const actions = byId('slot-actions').querySelectorAll('button')
  actions.forEach((button, row) => {
    button.addEventListener('click', () => host.machine()?.choose(row), { signal })
  })

  // Both screens stay live for keyboard and gamepad users. Only update labels
  // when stock, balance, the cursor or the merchant's animation phase changes.
  let rendered: unknown[] = []
  function changed(...state: unknown[]) {
    if (state.length === rendered.length && state.every((value, index) => value === rendered[index])) return false
    rendered = state
    return true
  }
  function refreshShop() {
    const merchant = host.shop()!
    const ready = merchant.ready
    const cursor = merchant.selection
    const score = inventory.score
    if (!changed(ready, cursor, score, ...inventory.stock)) return
    byId('shop-score').textContent = 'Score ' + score
    play.disabled = swap.disabled = dwarf.disabled = !ready
    play.classList.toggle('selected', ready && cursor === 0)
    leave.classList.toggle('selected', ready && cursor === 7)
    shelves.forEach((button, index) => {
      const item = inventory.stock[index]
      button.disabled = !ready || !item
      button.classList.toggle('selected', ready && !!item && cursor === index + 1)
      button.replaceChildren()
      button.hidden = !item
      button.style.gridColumn = String(index + 1)
      if (!item) return
      const price = document.createElement('span')
      price.textContent = String(item.price)
      button.append(price, item.title)
    })
  }
  function refreshSlots() {
    const machine = host.machine()!
    const ready = machine.betting
    const cursor = machine.selectedRow
    const score = inventory.score
    const bet = machine.wager
    if (!changed(ready, cursor, score, bet)) return
    byId('slot-score').textContent = String(score)
    byId('slot-bet').textContent = String(bet)
    actions.forEach((button, row) => {
      button.disabled = !machine.canChoose(row)
      button.classList.toggle('selected', ready && row === cursor)
    })
  }
  function refresh(view: 'shop' | 'slots') {
    if (view === 'shop') refreshShop()
    else refreshSlots()
  }
  function show(view: PhoneView) {
    if (dialog.open) dialog.close()
    shop.hidden = view !== 'shop'
    slots.hidden = view !== 'slots'
    host.shop()?.setTouchMenu(!shop.hidden || !slots.hidden)
    const machine = host.machine()
    machine?.setTouchMenu(!slots.hidden)
    if (!slots.hidden && machine) {
      amounts.forEach((button, row) => { button.textContent = machine.label(row) })
    }
    rendered = [] // Redraw whichever screen opens.
  }
  return { refresh, show, dialog }
}
