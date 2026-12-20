import Phaser from 'phaser'
import {Hero,solid} from './movement'
import {Enemy} from './world'

type Unit = {data:Enemy, sprite:Phaser.GameObjects.Sprite, dir:number, wait:number}
type Shot = {sprite:Phaser.GameObjects.Sprite, speed:number, remaining:number}

export class Combat {
  units:Unit[]=[]
  shots:Shot[]=[]
  cooldown=0
  strike=0
  immune=0
  hp=100
  lives=1
  constructor(private scene:Phaser.Scene, private hero:Hero, private mage:boolean) {}

  enter(enemies:Enemy[], group:Phaser.GameObjects.Container) {
    this.shots=[]
    this.units=[]
    for(const data of enemies) {
      if(data.hp<=0) continue
      const sprite=this.scene.add.sprite(data.x,data.y,data.type_name).setOrigin(.5,1)
      group.add(sprite)
      this.units.push({data,sprite,dir:data.dir?1:-1,wait:0})
    }
  }

  private attack(group:Phaser.GameObjects.Container) {
    const h=this.hero
    const direction=h.direction==='right'?1:-1
    this.cooldown=this.mage?13:25
    this.strike=10
    this.scene.sound.play(this.mage?'Charge':'Sabre')
    if(this.mage) {
      const sprite=this.scene.add.sprite(h.x+40*direction,h.y-30,'charge')
      sprite.play('chargego0left').setFlipX(direction>0)
      group.add(sprite)
      this.shots.push({sprite,speed:7*direction,remaining:250})
    } else {
      for(const unit of this.units) {
        const dx=(unit.sprite.x-h.x)*direction
        if(dx>=-8 && dx<=58 && Math.abs(unit.sprite.y-h.y)<55) unit.data.hp-=50
      }
    }
  }

  tick(fire:boolean,group:Phaser.GameObjects.Container) {
    const h=this.hero
    const grid=h.level.rooms[h.room].grid
    const wall=(x:number,y:number)=>solid(grid[Math.floor(y/16)]?.[Math.floor(x/16)])
    if(this.immune) this.immune--
    if(this.cooldown) this.cooldown--
    if(this.strike) this.strike--
    if(fire && !this.cooldown) this.attack(group)
    this.shots=this.shots.filter(({sprite,speed},i)=>{
      const shot=this.shots[i]
      sprite.x+=speed
      shot.remaining-=Math.abs(speed)
      const unit=this.units.find(u=>u.data.hp>0 && Math.abs(u.sprite.x-sprite.x)<22 &&
        sprite.y>=u.sprite.y-u.sprite.height && sprite.y<=u.sprite.y+8)
      if(unit) unit.data.hp-=50
      if(unit || shot.remaining<=0 || wall(sprite.x,sprite.y)) {
        sprite.destroy()
        return false
      }
      return true
    })
    this.units=this.units.filter(unit=>{
      const {sprite:s,data:d}=unit
      if(d.hp<=0) {
        s.destroy()
        return false
      }
      const flying=['Fly','Bee','Bat','Ghost'].includes(d.type_name)
      const reach=Math.min(s.height,64)
      const near=Math.abs(h.x-s.x)<32 && Math.abs(h.y-32-(s.y-reach/2))<(reach+30)/2
      if(unit.wait) unit.wait--
      if(near && !unit.wait) {
        unit.wait=55
        if(!this.immune) {
          this.hp-=10
          this.immune=63
          if(this.hp<=0 && this.lives>0) {
            this.lives--
            this.hp=100
          }
        }
      }
      const mobile=!d.boss && !['Spider','Dendroid','Archer','WoodArcher','Fish'].includes(d.type_name)
      if(mobile && !near) {
        const next=s.x+unit.dir
        if(next<12 || next>788 || wall(next,s.y-8) || (!flying && !wall(next,s.y+2))) unit.dir*=-1
        else s.x=next
        if(flying) s.y=d.y+Math.round(10*Math.sin((s.x-d.x)/32))
      }
      const action=near?'strike1':mobile?'go1':'stay1'
      const side=unit.dir>0?'right':'left'
      const anim=[action+side,action+'left','go0left','stay1left','stay0left']
        .map(suffix=>d.type_name+suffix).find(key=>this.scene.anims.exists(key))
      if(anim) s.play(anim,true)
      return true
    })
  }
}
