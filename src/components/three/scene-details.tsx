"use client";
import * as React from "react";
import * as THREE from "three";
import {RoundedBox} from "@react-three/drei";
import {type FurnitureKind} from "@/lib/furniture";

// Curved leaves share a single mesh and material. All coordinates are local metres.
export function Foliage({height=1,width=.55,seed=0}:{height?:number;width?:number;seed?:number}){
  const geometry=React.useMemo(()=>{
    const pos:number[]=[],rgb:number[]=[],index:number[]=[];
    for(let n=0;n<48;n++){
      const angle=n*2.39996+seed,cos=Math.cos(angle),sin=Math.sin(angle);
      const shade=new THREE.Color(["#315037","#62834a","#536e34","#788f4d","#44603a"][n%5]);
      const radius=width*(.24+.26*(n%11)/10);
      const length=height*(.57+.43*(n%17)/16);
      const base=pos.length/3;
      for(let i=0;i<=8;i++){
        const t=i/8,spread=Math.sin(t*Math.PI)**.7*width*.082;
        for(const j of [-1,0,1]){
          const r=radius*t*t;
          pos.push(cos*r-sin*spread*j,length*(1.42*t-.45*t**4)-Math.abs(j)*spread*.4,sin*r+cos*spread*j);
          const brightness=(.34+t*.75)*(j===0?1.2:1);
          rgb.push(shade.r*brightness,shade.g*brightness,shade.b*brightness);
        }
        if(i>0)for(let k=0;k<2;k++){
          const a=base+(i-1)*3+k;
          index.push(a,a+3,a+1,a+1,a+3,a+4);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
    g.setIndex(index);g.computeVertexNormals();return g;
  },[height,width,seed]);
  return <mesh geometry={geometry} castShadow receiveShadow><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={.76}/></mesh>;
}

export function Contact({w,d}:{w:number;d:number}){
  return <mesh position={[0,.013,0]} rotation={[-Math.PI/2,0,0]} renderOrder={1}>
    <planeGeometry args={[w+.42,d+.42]}/>
    <shaderMaterial transparent depthWrite={false}
      uniforms={{extent:{value:new THREE.Vector2(w,d)}}}
      vertexShader="varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
      fragmentShader="varying vec2 v;uniform vec2 extent;void main(){vec2 q=abs(v-.5)*(extent+.42)-extent*.5;float a=length(max(q,0.));gl_FragColor=vec4(.065,.033,.015,.35*(1.-smoothstep(0.,.205,a)));}"/>
  </mesh>;
}

export function Styling({kind,w,d,h}:{kind:FurnitureKind;w:number;d:number;h:number}){
  if(kind==="dining-table" || kind==="coffee-table" || kind==="side-table"){
    const tall=kind==="dining-table",size=tall?.18:.095;
    return <group position={[0,h+.004,0]}>
      <mesh castShadow position={[0,.014,0]}><cylinderGeometry args={[size*1.34,size*1.28,.028,32]}/><meshStandardMaterial color="#83502b" roughness={.56}/></mesh>
      <mesh castShadow position={[0,size*.69+.028,0]}><sphereGeometry args={[size*.63,20,16]}/><meshStandardMaterial color="#c58a60" roughness={.43}/></mesh>
      <mesh castShadow position={[0,size*1.38+.028,0]}><cylinderGeometry args={[size*.24,size*.38,size*.49,22]}/><meshStandardMaterial color="#bd7950"/></mesh>
      <group position={[0,size*1.59,0]}><Foliage width={size*1.9} height={size*1.8}/></group>
      {kind==="coffee-table" && [0,1].map(i=><mesh key={i} position={[w*.28,.017+i*.033,0]} rotation={[0,.13*i,0]} castShadow><boxGeometry args={[.17,.032,.21]}/><meshStandardMaterial color={i?"#c5a071":"#404c40"}/></mesh>)}
    </group>;
  }
  if(kind==="sofa" || kind==="armchair"){
    return <>{(kind==="sofa"?[-1,1]:[0]).map(i=><RoundedBox key={i} args={[.395,.39,.155]} radius={.073} smoothness={3} position={[i*(w*.5-.41),.645,-d*.14]} rotation={[-.27,i*-.15,i*-.18]} castShadow receiveShadow>
      <meshStandardMaterial color={i===1?"#d4ad73":"#f0d9ba"} roughness={.96}/>
    </RoundedBox>)}</>;
  }
  return null;
}
