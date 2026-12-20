import Phaser from 'phaser'
import {Hero} from './movement'
import {Combat} from './combat'
import {Episode,Item,Lift,World,paint} from './world'

const params=new URLSearchParams(location.search)
const index=Phaser.Math.Clamp(Math.trunc(Number(params.get('episode'))||1),1,26)-1
const character=params.get('hero')==='2'?'Dwarf2':'Dwarf1'
const sounds=['GoldenCoins','BlueGem','GreenGem','PurpleGem','RedGem','WhiteGem','KeyPickup','Bottle','Charge','Sabre','Teleport']

class Game extends Phaser.Scene {
  private hero!:Hero
  private combat!:Combat
  private player!:Phaser.GameObjects.Sprite
  private keys!:Phaser.Types.Input.Keyboard.CursorKeys
  private fire!:Phaser.Input.Keyboard.Key
  private episode!:Episode
  private objects!:Phaser.GameObjects.Container
  private pickups=new Map<Item,Phaser.GameObjects.Sprite>()
  private picked=new Set<Item>()
  private visited=new Set<number>()
  private hud!:Phaser.GameObjects.Container
  private surface!:Phaser.Textures.CanvasTexture
  private lifts:Lift[]=[]
  private menu!:Phaser.GameObjects.Container
  private choice=index
  private dwarf=character
  private score=0
  private found=0
  private elapsed=0
  private portalTime=0
  private message!:Phaser.GameObjects.Text
  private over=false

  preload() {
    this.load.setPath('game/')
    const bar=this.add.graphics()
    this.load.on('progress',(p:number)=>bar.clear().fillStyle(0xb78a52).fillRect(240,299,320*p,2))
    this.load.image('menu','menu1.jpg')
    for(const id of ['panel','heart','select',character+'Icon']) this.load.image(id,id+'.png')
    this.load.spritesheet('digits','digits.png',{frameWidth:10,frameHeight:20})
    this.load.once('filecomplete-json-episode',(_:string,__:string,episode:Episode)=>{
      this.episode=episode
      const tiles=new Set([episode.opened,episode.lift])
      for(const room of Object.values(episode.rooms)) {
        tiles.add(room.background)
        for(const [id] of room.layers) tiles.add(id)
      }
      for(const id of tiles) this.load.image(id,id+'.png')
    })
    this.load.once('filecomplete-json-world',(_:string,__:string,world:World)=>{
      for(const [name,clip] of Object.entries(world.clips)) {
        this.load.spritesheet(name,name+'.png',{frameWidth:clip.width,frameHeight:clip.height})
      }
    })
    this.load.json('episode','episode'+index+'.json')
    this.load.json('world','world.json')
    for(const id of sounds) this.load.audio(id,id+'.ogg')
  }

  create() {
    const world:World=this.cache.json.get('world')
    for(const [key,clip] of Object.entries(world.clips)) {
      for(const [action,seq] of Object.entries(clip.timeline)) {
        this.anims.create({key:key+action,repeat:-1,frameRate:1000,
          frames:seq.map(([frame,ms])=>({key,frame,duration:Math.max(0,ms-1)}))})
      }
    }
    const e=this.episode
    this.hero=new Hero(e)
    this.combat=new Combat(this,this.hero,character==='Dwarf1')
    const candidates=Object.values(e.rooms).flatMap(room=>room.items.filter(i=>i.name==='KeyMain'))
    Phaser.Utils.Array.Shuffle(candidates).slice(e.keys).forEach(item=>this.picked.add(item))
    const keyboard=this.input.keyboard!
    this.keys=keyboard.createCursorKeys()
    this.fire=keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.CTRL)
    this.surface=this.textures.createCanvas('room',800,544)!
    this.add.image(0,0,'room').setOrigin(0)
    this.lifts=e.routes.map(r=>new Lift(r,this.add.image(-100,-100,e.lift).setOrigin(.5,0)))
    this.objects=this.add.container()
    this.player=this.add.sprite(this.hero.x,this.hero.y,character).setOrigin(.5,1)
    this.add.image(0,486,'panel').setOrigin(0)
    this.add.image(276,546,character+'Icon').setOrigin(0)
    this.add.image(276,546,'select').setOrigin(0)
    this.hud=this.add.container()
    this.message=this.add.text(400,60,'',{fontFamily:'Georgia',fontSize:'19px',align:'center',color:'#ffe5ac',backgroundColor:'#22140cec',padding:{x:18,y:8}}).setOrigin(.5,0).setVisible(false)
    this.menu=this.add.container().setVisible(false)
    const handleMenu=(event:KeyboardEvent)=>{
      if(this.sound.locked) this.sound.unlock()
      if(event.repeat) return
      if(event.code==='Escape' && !this.over) {
        this.menu.setVisible(!this.menu.visible)
        if(this.menu.visible) this.drawMenu()
        return
      }
      if(!this.menu.visible) return
      if(event.code==='ArrowLeft') this.choice=(this.choice+25)%26
      if(event.code==='ArrowRight') this.choice=(this.choice+1)%26
      if(['ArrowUp','ArrowDown'].includes(event.code)) this.dwarf=this.dwarf==='Dwarf1'?'Dwarf2':'Dwarf1'
      if(event.code==='Enter') location.search='?episode='+(this.choice+1)+'&hero='+this.dwarf.slice(-1)
      this.drawMenu()
    }
    window.addEventListener('keydown',handleMenu)
    this.events.once('shutdown',()=>window.removeEventListener('keydown',handleMenu))
    this.showRoom()
    this.game.canvas.dataset.episode=e.name
  }

  private drawMenu() {
    const world:World=this.cache.json.get('world')
    this.menu.removeAll(true)
    this.menu.add(this.add.image(0,0,'menu').setOrigin(0))
    const line=(y:number,text:string,size:number)=>this.menu.add(this.add.text(413,y,text,{
      fontFamily:'Georgia',fontStyle:'bold',fontSize:size+'px',color:'#ffe6ad',stroke:'#341807',strokeThickness:5
    }).setOrigin(.5))
    line(170,this.over?'Game Over':'New Game',32)
    line(244,'◀   Episode '+(this.choice+1)+'   ▶',22)
    line(278,world.episodes[this.choice].name,18)
    line(350,'▲   '+(this.dwarf==='Dwarf1'?'Fafnir':'Thorvald')+'   ▼',23)
    line(436,'Enter   ·   Start',19)
    if(!this.over) line(473,'Esc   ·   Resume',17)
  }

  private showHud() {
    this.hud.removeAll(true)
    const digits=(x:number,y:number,n:number)=>Array.from(String(n),(digit,i)=>{
      this.hud.add(this.add.image(x+i*11,y,'digits',Number(digit)).setOrigin(0))
    })
    const hp=Math.round(this.combat.hp*41/100)
    this.hud.add(this.add.image(90,550,'heart').setOrigin(0).setCrop(0,41-hp,50,hp))
    digits(112,566,this.combat.lives)
    digits(612,556,this.score)
    const map=this.add.graphics()
    this.hud.add(map)
    const id=this.hero.room
    for(const n of this.visited) {
      const x=n%80-id%80,y=Math.floor(n/80)-Math.floor(id/80)
      if(x>=-5 && x<5 && Math.abs(y)<=2) map.fillStyle(n===id?0xb42714:0x80552d).fillRect(210+x*9,563+y*9,8,8)
    }
  }

  private showRoom() {
    this.objects.removeAll(true)
    this.pickups.clear()
    const id=this.hero.room
    this.visited.add(id)
    const room=this.episode.rooms[id]
    paint(this,this.surface,room,this.found>=this.episode.keys?this.episode.opened:undefined)
    for(const item of room.items) {
      if(this.picked.has(item)) continue
      const sprite=this.add.sprite(item.x,item.y,item.name).play(item.name+'goleft')
      this.objects.add(sprite)
      if(!item.name.startsWith('Arrow') && item.name!=='Teleport') this.pickups.set(item,sprite)
    }
    this.combat.enter(room.enemies,this.objects)
    this.showHud()
    this.game.canvas.dataset.room=String(id)
  }

  private collect() {
    const h=this.hero
    for(const [item,sprite] of this.pickups) {
      if(item.x<h.x-48 || item.x>=h.x+48 || item.y<h.y-this.player.height || item.y>=h.y) continue
      const name=item.name
      let sound=''
      if(name.startsWith('Bottle')) {
        if(this.combat.hp>=100) continue
        this.combat.hp=Math.min(100,this.combat.hp+(name==='Bottle1'?25:50))
        sound='Bottle'
      } else if(name==='KeyMain') {
        this.found++
        sound='KeyPickup'
        if(this.found===this.episode.keys) paint(this,this.surface,this.episode.rooms[h.room],this.episode.opened)
      } else if(name.endsWith('Coin')) sound='GoldenCoins'
      else if(/^(Diamond|Gem)/.test(name)) sound=name.replace(/^(Diamond|Gem)/,'')+'Gem'
      if(sound) this.sound.play(sound)
      this.score+=item.score
      this.picked.add(item)
      this.pickups.delete(item)
      sprite.destroy()
      this.showHud()
    }
  }

  private teleport() {
    if(this.time.now<this.portalTime) return
    const h=this.hero
    const portals=this.episode.portals
    const p=portals.find(t=>t.room===h.room && h.x>=t.x && h.x<t.x+64 && h.y>=t.y && h.y<t.y+64)
    if(!p || p.kind===2 || (p.kind!==1 && !this.keys.down.isDown)) return
    if(p.kind===3 ? this.found<this.episode.keys : p.disabled) return
    const dest=portals.find(t=>t.id===p.dest)
    if(!dest || !this.episode.rooms[dest.room]) return
    this.sound.play('Teleport')
    this.portalTime=this.time.now+5000
    Object.assign(h,{x:dest.x+32,y:dest.y+62,room:dest.room,ascent:0,ladder:false,riding:undefined})
  }

  private tick() {
    const h=this.hero
    const before=h.room
    for(const lift of this.lifts) {
      const {x,y}=lift.sprite
      lift.move(h.room)
      if(h.riding===lift.sprite) {
        h.x+=lift.sprite.x-x
        h.y+=lift.sprite.y-y
      }
    }
    h.platforms=this.lifts.map(l=>l.sprite)
    const k=this.keys
    h.tick(+k.right.isDown-+k.left.isDown,k.space.isDown,+k.down.isDown-+k.up.isDown)
    this.teleport()
    if(before!==h.room) this.showRoom()
    this.collect()
    const hp=this.combat.hp
    this.combat.tick(this.fire.isDown,this.objects)
    if(hp!==this.combat.hp) this.showHud()
    if(this.combat.hp<=0) {
      this.over=true
      this.menu.setVisible(true)
      this.drawMenu()
    }
    const msg=this.episode.rooms[h.room].messages.find(m=>Math.abs(m.x-h.x)<32 && Math.abs(m.y-h.y+32)<48)
    this.message.setVisible(!!msg)
    if(msg) this.message.setText(msg.text.trim())
  }

  update(_:number,delta:number) {
    if(this.menu.visible) return
    this.elapsed+=Math.min(delta,100)
    while(this.elapsed>=16 && !this.over) {
      this.elapsed-=16
      this.tick()
    }
    const h=this.hero
    this.player.setPosition(h.x,h.y).play(character+(this.combat.strike?'strike1':h.action)+h.direction,true)
    this.player.setAlpha(this.combat.immune%8>3?.45:1)
  }
}

new Phaser.Game({
  type:Phaser.CANVAS,parent:'main',width:800,height:600,pixelArt:true,scene:Game,
  scale:{mode:Phaser.Scale.FIT,max:{width:800,height:600},autoCenter:Phaser.Scale.CENTER_BOTH}
})
