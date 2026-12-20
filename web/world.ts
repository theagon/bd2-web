import Phaser from 'phaser'
import {Level} from './movement'

export type Clip = {width:number,height:number,timeline:Record<string,[number,number][]>}
export type Item = {name:string,x:number,y:number,score:number}
export type Enemy = {type_name:string,x:number,y:number,dir:number,hp:number,boss:boolean}
type Color = [number,number,number]
type Room = {
  grid:string[], items:Item[], enemies:Enemy[], messages:{x:number,y:number,text:string}[],
  layers:[string,number,number,boolean,string][], background:string,
  ambient:Color, mode:number, lights:[number,number,number,Color][]
}
export type Episode = Level & {
  name:string, rooms:Record<number,Room>, keys:number,opened:string, lift:string, routes:[number,number][][],
  portals:{id:number,room:number,x:number,y:number,disabled:boolean,dest:number,kind:number}[]
}
export type World = {episodes:{name:string,count:number}[],clips:Record<string,Clip>}

export function paint(scene:Phaser.Scene, surface:Phaser.Textures.CanvasTexture, room:Room, opened?:string) {
  const ctx=surface.context
  const image=(id:string)=>scene.textures.get(id).getSourceImage() as HTMLImageElement
  ctx.fillStyle=ctx.createPattern(image(room.background),'repeat')!
  ctx.fillRect(0,0,800,544)
  for(const [id,x,y,flip,kind] of room.layers) {
    if(kind==='faith') continue
    const tile=image(kind==='gate' && opened ? opened : id)
    ctx.save()
    ctx.translate(x+(flip?tile.width:0),y)
    if(flip) ctx.scale(-1,1)
    ctx.drawImage(tile,0,0)
    ctx.restore()
  }
  if(room.mode) {
    const light=document.createElement('canvas')
    light.width=800
    light.height=544
    const map=light.getContext('2d')!
    map.fillStyle='rgb('+room.ambient.join(',')+')'
    map.fillRect(0,0,800,544)
    map.globalCompositeOperation='lighter'
    for(const [x,y,r,color] of room.lights) {
      if(r<=0) continue
      const g=map.createRadialGradient(x,y,0,x,y,r)
      g.addColorStop(0,'rgb('+color.join(',')+')')
      g.addColorStop(1,'rgba('+color.join(',')+',0)')
      map.fillStyle=g
      map.fillRect(x-r,y-r,r*2,r*2)
    }
    ctx.save()
    ctx.globalCompositeOperation=room.mode===1?'multiply':'lighter'
    ctx.drawImage(light,0,0)
    ctx.restore()
  }
  surface.refresh()
}

export class Lift {
  x:number
  y:number
  target=1
  constructor(public route:[number,number][],public sprite:Phaser.GameObjects.Image) {
    ;[this.x,this.y]=route[0]
  }
  move(room:number) {
    const [tx,ty]=this.route[this.target%this.route.length]
    const distance=Math.hypot(tx-this.x,ty-this.y)
    if(distance<=2) {
      this.x=tx
      this.y=ty
      this.target++
    } else {
      this.x+=2*(tx-this.x)/distance
      this.y+=2*(ty-this.y)/distance
    }
    this.sprite.setPosition(Math.round(this.x)-room%80*800, Math.round(this.y)-Math.floor(room/80)*544)
  }
}
