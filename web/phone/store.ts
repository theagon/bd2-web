import { byId, type PhoneHost, type PhoneView } from './host'

export function bindStore(host: PhoneHost, signal: AbortSignal) {
  const shop = byId('shop-controls')
  const slots = byId('slot-controls')
  const dialog = byId('buy-dialog') as HTMLDialogElement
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
  byId('cancel-buy').addEventListener('click', () => dialog.close(), { signal })
  // A key inside the purchase dialog must never trigger the shop beneath it.
  dialog.addEventListener('keydown', (event) => event.stopPropagation(), { signal })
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
  let lastStock: typeof inventory.stock = []
  let lastScore = -1
  let lastSelection = -1
  let lastReady = false
  let lastBet = -1
  function refresh(view: 'shop' | 'slots') {
    const score = inventory.score
    if (view === 'shop') {
      const merchant = host.shop()!
      const ready = merchant.ready
      const cursor = merchant.selection
      if (lastReady === ready && lastSelection === cursor && lastScore === score &&
          lastStock === inventory.stock) return
      lastStock = inventory.stock
      lastReady = ready
      lastSelection = cursor
      lastScore = score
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
    } else {
      const machine = host.machine()!
      const ready = machine.betting
      const cursor = machine.selectedRow
      const bet = machine.wager
      if (lastReady === ready && lastSelection === cursor && lastScore === score && lastBet === bet) return
      lastReady = ready
      lastSelection = cursor
      lastScore = score
      lastBet = bet
      byId('slot-score').textContent = String(score)
      byId('slot-bet').textContent = String(bet)
      actions.forEach((button, row) => {
        button.disabled = !machine.canChoose(row)
        button.classList.toggle('selected', ready && row === cursor)
      })
    }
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
    lastSelection = -1
  }
  return { refresh, show, confirming: () => dialog.open }
}
