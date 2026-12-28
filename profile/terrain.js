import vertex from './earth.vert?raw';
import fragment from './earth.frag?raw';
import elevation from './gebco-elevation.jpg';
import bathymetry from './gebco-bathymetry.jpg';
import albedo from './blue-marble.jpg';
import lights from './black-marble-2016.jpg';

async function load(url,width){
  const response=await fetch(url);
  if(!response.ok)throw Error('Map unavailable');
  const size=Math.min(width,url===lights?3600:5400);
  return createImageBitmap(await response.blob(),{
    resizeWidth:size,resizeHeight:size/2,resizeQuality:'high',colorSpaceConversion:'none'
  });
}

// Sparse points for the 2D fallback on devices without WebGL 2.
export async function nightPoints(vector){
  const image=await load(lights,1800);
  const raster=document.createElement('canvas');
  const w=raster.width=image.width,h=raster.height=image.height;
  const ctx=raster.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  image.close();
  const pixels=ctx.getImageData(0,0,w,h).data;
  const points=[];
  for(let i=0;i<w*h;i++){
    const level=pixels[i*4];
    if(level<86)continue;
    const lon=(i%w+.5)*360/w-180,lat=90-(Math.floor(i/w)+.5)*180/h;
    points.push(...vector(lon,lat),level/255);
  }
  return new Float32Array(points);
}

function compile(gl){
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  return name=>gl.getUniformLocation(program,name);
}

function mesh(gl,columns){
  const stride=columns+1;
  const indices=new Uint32Array(3*columns*columns);
  let k=0;
  for(let row=0;row<columns/2;row++){
    for(let i=row*stride;i<row*stride+columns;i++){
      indices[k++]=i;indices[k++]=i+stride;indices[k++]=i+1;
      indices[k++]=i+1;indices[k++]=i+stride;indices[k++]=i+stride+1;
    }
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  return indices.length;
}

export async function createTerrain(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,powerPreference:'low-power'});
  if(!gl)throw Error('WebGL 2 unavailable');
  const uniform=compile(gl);
  const small=matchMedia('(max-width: 700px)').matches;
  const resolution=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),small?2560:5400);
  const columns=small?432:720;
  const count=mesh(gl,columns);
  gl.uniform1i(uniform('columns'),columns);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  await Promise.all(Object.entries({elevation,albedo,lights,bathymetry}).map(async ([name,url],i)=>{
    const image=await load(url,resolution);
    const mono=name!=='albedo';
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,mono?gl.R8:gl.RGB8,mono?gl.RED:gl.RGB,gl.UNSIGNED_BYTE,image);
    image.close();
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(uniform(name),i);
  }));
  if(gl.getError()!==gl.NO_ERROR)throw Error('Map upload failed');
  const camera=uniform('camera'),sun=uniform('sun'),diameter=uniform('diameter');
  return (width,ratio,rotation,light)=>{
    const size=Math.min(width,small?1280:2160);
    if(canvas.width!==size)canvas.width=canvas.height=size;
    gl.viewport(0,0,size,size);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(camera,false,rotation);
    gl.uniform3fv(sun,light);
    gl.uniform1f(diameter,ratio);
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
  };
}
