import { z } from "zod";
import { cartSchema, FoodError } from "@/lib/food";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey,resolveInstanceOrg } from "@/server/bot/auth";
import { botMenu,draftFoodCart } from "@/server/food/cart";
import { foodCatalog } from "@/server/food/service";

export async function GET(req:Request){
  const denied=requireBotKey(req);if(denied)return denied;
  const org=await resolveInstanceOrg();if(!org)return apiError(404,"no_org","Organização indisponível.");
  const stores=await botMenu(org);
  const selected=new URL(req.url).searchParams.get("loja");
  if(!selected)return Response.json({stores});
  const store=stores.find(item=>item.id===selected);
  if(!store)return apiError(404,"not_found","Loja indisponível.");
  return Response.json({store,items:(await foodCatalog(store.id)).menu});
}
const input=z.object({shop:z.uuid(),conversationId:z.string().min(1).max(160),items:cartSchema});
export async function POST(req:Request){
  const denied=requireBotKey(req);if(denied)return denied;
  const body=await parseBody(req,input);if(!body.ok)return body.response;
  const org=await resolveInstanceOrg();if(!org)return apiError(404,"no_org","Organização indisponível.");
  try{return Response.json(await draftFoodCart(org,body.data.shop,body.data.conversationId,body.data.items),{status:201});}
  catch(error){return apiError(409,"food_cart",error instanceof FoodError?error.message:"Não foi possível preparar o carrinho.");}
}
