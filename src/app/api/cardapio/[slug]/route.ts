import { z } from "zod";
import { checkoutSchema, FoodError } from "@/lib/food";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { checkoutFood, foodCatalog, pricedFoodQuote, rateFood, publishedShop } from "@/server/food/service";
import { openFoodShare } from "@/server/food/cart";
import { issueFoodPix,issueFoodCard } from "@/server/food/payment";

const input=z.discriminatedUnion("op",[
  z.object({op:z.literal("opened"),id:z.uuid()}),
  z.object({op:z.literal("quote"),checkout:checkoutSchema}),
  z.object({op:z.literal("checkout"),checkout:checkoutSchema,expected:z.number().int().min(1).max(20000000)}),
  z.object({op:z.literal("rating"),id:z.uuid(),stars:z.number().int().min(1).max(5),feedback:z.string().trim().max(600).default("")}),
  z.object({op:z.literal("card"),id:z.uuid()}),
  z.object({op:z.literal("pix"),id:z.uuid()}),
]);
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;
  if(!/^[a-z0-9-]{3,64}$/.test(slug)) return Response.json({error:"Cardápio indisponível."},{status:404});
  if(!checkRateLimit("food-checkout:"+slug+":"+clientIp(req.headers),{windowMs:60000,max:36}).allowed){
    return Response.json({error:"Aguarde um momento antes de tentar novamente."},{status:429});
  }
  const reader=req.body?.getReader();
  const buffer=new Uint8Array(32*1024);
  let length=0;
  try {
    if(!reader) return Response.json({error:"Envie os dados do pedido."},{status:400});
    for(;;){
      const chunk=await reader.read();
      if(chunk.done)break;
      if(length+chunk.value.length>buffer.length){
        await reader.cancel();
        return Response.json({error:"Pedido muito grande."},{status:413});
      }
      buffer.set(chunk.value,length);length+=chunk.value.length;
    }
    const parsed=input.safeParse(JSON.parse(new TextDecoder().decode(buffer.subarray(0,length))));
    if(!parsed.success)return Response.json({error:"Confira o nome, o telefone, os itens e os dados do pedido."},{status:422});
    const data=parsed.data;
    if(data.op==="opened"){
      await openFoodShare(slug,data.id);
      return Response.json({ok:true});
    }
    if(data.op==="rating") return Response.json(await rateFood(slug,data.id,data.stars,data.feedback));
    if(data.op==="card"||data.op==="pix"){
      if(!checkRateLimit("food-pix:"+data.id+":"+clientIp(req.headers),{windowMs:60000,max:5}).allowed) return Response.json({error:"Aguarde para consultar o pagamento novamente."},{status:429});
      return Response.json(data.op==="card"?await issueFoodCard(slug,data.id):await issueFoodPix(slug,data.id),{headers:{"Cache-Control":"no-store"}});
    }
    if(data.op==="checkout") return Response.json({id:await checkoutFood(slug,data.checkout,data.expected)},{status:201});
    const shop=await publishedShop(slug);
    if(!shop)return Response.json({error:"Cardápio indisponível."},{status:404});
    const {menu,delivery}=await foodCatalog(shop.id);
    const quote=await pricedFoodQuote(shop,data.checkout,menu,delivery);
    return Response.json({subtotal:quote.subtotal,fee:quote.fee,total:quote.total,discount:quote.discount,earned:quote.earned,points:quote.points,estimate:quote.estimate}, {headers:{"Cache-Control":"no-store"}});
  }catch(error){
    if(error instanceof SyntaxError)return Response.json({error:"Confira o pedido."},{status:400});
    if(error instanceof FoodError)return Response.json({error:error.message},{status:409});
    return Response.json({error:"Não foi possível concluir. Consulte o mesmo pedido antes de tentar novamente."},{status:503});
  }
}
