import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Vehicle } from './types';
const palette = {healthy:'#318451',degraded:'#cb7d27',offline:'#bd4951',maintenance:'#787f91'};
const rackPositions = [[23,21],[23,33],[43,17],[43,29],[43,41],[58,17],[58,29],[58,41],[79,23],[79,40],[74,70],[82,70],[72,82],[80,82]];
const position = (vehicle: Vehicle) => vehicle.telemetry?.position ?? null;
export default function Scene({vehicles,onSelect,selected,onError}: {vehicles:Vehicle[];onSelect:(id:string)=>void;selected?:string;onError:()=>void}) {
  const root = useRef<HTMLDivElement>(null);
  const current = useRef({vehicles,onSelect,selected});
  current.current={vehicles,onSelect,selected};
  useEffect(()=>{
    const host=root.current;
    if(!host)return;
    let renderer:THREE.WebGLRenderer;
    try { renderer=new THREE.WebGLRenderer({antialias:true}); } catch {onError();return;}
    const scene=new THREE.Scene();
    scene.background=new THREE.Color('#e8eef2');
    const camera=new THREE.PerspectiveCamera(44,1,.1,600);
    camera.position.set(125,118,133);
    const orbit=new OrbitControls(camera,renderer.domElement);
    orbit.target.set(50,0,50);
    orbit.enableDamping=true;
    orbit.maxPolarAngle=Math.PI*.47;
    orbit.minDistance=30;orbit.maxDistance=235;
    const ambient=new THREE.HemisphereLight(0xffffff,0x556575,2.5);
    scene.add(ambient);
    const sun=new THREE.DirectionalLight(0xffffff,2);
    sun.position.set(60,100,25);scene.add(sun);
    function box(w:number,h:number,d:number,x:number,y:number,z:number,color:string) {
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color}));
      mesh.position.set(x,y,z);scene.add(mesh);return mesh;
    }
    box(106,1,106,50,-.7,50,'#b3c3cd');
    box(102,.25,102,50,-.03,50,'#d6e0e6');
    box(102,.10,5,50,.16,52,'#f2f5f6');
    box(5,.10,100,32,.16,50,'#f2f5f6');
    box(102,3,1,50,1.5,0,'#a3b4bf');
    box(1,3,100,0,1.5,50,'#a3b4bf');
    rackPositions.forEach(([x,z])=>{
      box(7,5,3,x,2.5,z,'#526b7f');
      for(let b=0;b<3;b++)box(1.65,1.5,2.75,x-2.25+2.25*b,5,z,'#b39064');
    });
    for(let x=12;x<30;x+=5)box(3,2.2,5,x,1.1,78,'#819b67');
    renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
    host.appendChild(renderer.domElement);
    const resize=new ResizeObserver(()=>{
      const {clientWidth,clientHeight}=host;
      if(clientHeight && clientWidth){renderer.setSize(clientWidth,clientHeight);camera.aspect=clientWidth/clientHeight;camera.updateProjectionMatrix();}
    });
    resize.observe(host);
    const ray=new THREE.Raycaster();
    const markers=new Map<string,THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>>();
    const geometry=new THREE.BoxGeometry(3.2,1.8,4.4);
    let down: {x:number;y:number}|undefined;
    const pointerDown=(event:PointerEvent)=>{down={x:event.clientX,y:event.clientY};};
    const pick=(event:PointerEvent)=>{
      if(!down||Math.hypot(event.clientX-down.x,event.clientY-down.y)>5)return;
      const rect=renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera);
      const hit=ray.intersectObjects([...markers.values()].filter(mesh=>mesh.visible))[0];
      if(hit)current.current.onSelect(hit.object.userData.id);
    };
    renderer.domElement.addEventListener('pointerdown',pointerDown);
    renderer.domElement.addEventListener('pointerup',pick);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.setAnimationLoop(()=>{
      const visible=new Set<string>();
      for(const v of current.current.vehicles){
        const p=position(v);
        if(!p)continue;
        visible.add(v.id);
        let mesh=markers.get(v.id);
        if(!mesh){
          mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:palette[v.status]}));
          mesh.userData.id=v.id;mesh.position.set(p.x,1,p.z);scene.add(mesh);markers.set(v.id,mesh);
        }
        mesh.material.color.set(palette[v.status]);
        mesh.material.emissive.set(current.current.selected===v.id?'#345c90':'#000000');
        mesh.position.x=THREE.MathUtils.lerp(mesh.position.x,p.x,reduced?1:.12);
        mesh.position.z=THREE.MathUtils.lerp(mesh.position.z,p.z,reduced?1:.12);
      }
      for(const [id,mesh] of markers) mesh.visible=visible.has(id);
      orbit.update();renderer.render(scene,camera);
    });
    return ()=>{
      renderer.setAnimationLoop(null);resize.disconnect();orbit.dispose();
      scene.traverse(object=>{
        if(object instanceof THREE.Mesh){object.geometry.dispose();object.material.dispose();}
      });
      geometry.dispose();renderer.dispose();renderer.domElement.remove();
    };
  },[]);
  return <div className="three" ref={root} aria-label="Interactive three-dimensional facility model"/>;
}
