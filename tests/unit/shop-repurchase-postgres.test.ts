import { expect, it, vi } from "vitest";
import * as database from "@/lib/db";
import { shopRepurchases } from "@/server/my-day/shop-repurchase";

const local = process.env.SHOP_CATALOG_POSTGRES_TEST === "1" &&
  /^postgres(?:ql)?:\/\/(?:[^/]*@)?127\.0\.0\.1(?::\d+)?\/wp_catalog_agent$/.test(process.env.DATABASE_URL ?? "");

it.runIf(local)("estima a recompra pelo intervalo local e limita a uma por cliente visível", async () => {
  const pg = await database.getSql().reserve();
  const mock = vi.spyOn(database, "getSql").mockReturnValue(pg);
  const input = {
    viewer: {role:"owner", userId:"actor", organizationId:"org"}, memberId:"member", team:false,
    timezone:"America/Sao_Paulo", now:new Date("2026-12-01T18:00:00Z"),
    from:"2026-12-01", to:"2026-12-01",
  };

  try {
    await pg`begin`;
    // All fixtures shadow production table names on this connection only.
    await pg.unsafe(`
      create temp table contact(organization_id text,id text,name text,archived_at timestamp,wa_identity text);
      create temp table conversation(organization_id text,id text,contact_id text,is_test boolean,archived boolean,
        assignee_id text,last_message_at timestamp);
      create temp table shop_order(organization_id text,contact_id text,connection_id text,placed_at timestamptz,data jsonb);
      create temp table shop_catalog_item(organization_id text,connection_id text,id text,external_id text,
        digital boolean,available boolean,data jsonb);
      create temp view shop_catalog_visible as select * from shop_catalog_item;
      create temp table shop_share(organization_id text,contact_id text,item_id text,message_id text,sent_at timestamptz);
      create temp table message(organization_id text,id text,status text);
      insert into contact values('org','contact','Ana',null,'5511999999999');
      insert into conversation values('org','conv','contact',false,false,'member',now());
      insert into shop_catalog_item values
        ('org','store','A','12:8',false,true,'{"title":"Café","variant":"250 g","productId":"12"}'),
        ('org','store','B','12:9',false,true,'{"title":"Café","variant":"500 g","productId":"12"}');
      insert into shop_order values
        ('org','contact','store','2026-11-21T12:00:00Z','{"payment":"Pago","items":[{"productId":"12","catalogId":"12:8"}]}'),
        ('org','contact','store','2026-11-22T01:00:00Z','{"payment":"Pago","items":[{"productId":"12","catalogId":"12:8"}]}'),
        ('org','contact','store','2026-11-11T15:00:00Z','{"payment":"Pago","items":[{"productId":"12","catalogId":"12:9"}]}'),
        ('org','contact','store','2026-11-11T14:00:00Z','{"payment":"Pago","status":"Reembolsado","items":[{"productId":"12","catalogId":"12:8"}]}');
    `);
    expect(await shopRepurchases(input)).toEqual([]);
    await pg`insert into shop_order values ('org','contact','store','2026-11-11T13:00:00Z',
      '{"payment":"Pago","items":[{"productId":"12","catalogId":"12:8"}]}')`;
    expect(await shopRepurchases(input)).toMatchObject([{
      detail:"Recompra estimada em 01/12 · Café · 250 g", href:"/inbox?conversation=conv&loja=store", title:"Ana",
    }]);
    expect(await shopRepurchases({...input, memberId:"other"})).toEqual([]);
    expect(await shopRepurchases({...input, team:true, memberId:"other"})).toHaveLength(1);
    expect(await shopRepurchases({...input, viewer:{...input.viewer,organizationId:"other"}})).toEqual([]);
    expect(await shopRepurchases({...input, from:"2026-12-02",to:"2026-12-08"})).toEqual([]);
    await pg`update shop_catalog_item set available=false where id='A'`;
    expect(await shopRepurchases(input)).toEqual([]);
    await pg`update shop_catalog_item set available=true`;
    await pg`insert into shop_share values('org','contact','A','msg','2026-11-30T15:00:00Z')`;
    await pg`insert into message values('org','msg','sent')`;
    expect(await shopRepurchases(input)).toEqual([]);
    await pg`update message set status='failed'`;
    await pg`insert into shop_order values('org','contact','store','2026-11-21T12:00:00Z',
      '{"payment":"Pago","items":[{"productId":"12","catalogId":"12:9"}]}')`;
    expect(await shopRepurchases(input)).toHaveLength(1);
    await pg`insert into shop_order values('org','contact','store','2026-11-30T12:00:00Z',
      '{"payment":"Pendente","items":[]}')`;
    expect(await shopRepurchases(input)).toEqual([]);
  } finally {
    await pg`rollback`;
    mock.mockRestore();
    pg.release();
  }
});
