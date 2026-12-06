import type { ReactNode } from "react";
import type { aestheticsCatalog } from "@/server/aesthetics/service";
import { Field, Operation, Section, Status, field, grid, money, muted } from "./forms";

type Catalog = Awaited<ReturnType<typeof aestheticsCatalog>>;

function Price({ initial = 0 }: { initial?:number }) {
  return <Field label="Valor em reais"><input className={field} name="price" inputMode="decimal"
    required defaultValue={(initial/100).toFixed(2).replace(".",",")}/></Field>;
}

function Archive({ kind, id, active }: { kind:"procedure"|"offer"|"professional";id:string;active:boolean }) {
  return <Operation op="archive" id={id} label={active ? "Desativar" : "Reativar"}>
    <input type="hidden" name="entity" value={kind}/><input type="hidden" name="active" value={String(!active)}/>
  </Operation>;
}

function Edit({ kind, id, name, active, detail, children, edit }: {
  kind:"procedure"|"offer"|"professional";id:string;name:string;active:boolean;
  detail:string;children:ReactNode;edit:boolean;
}) {
  return <li className="py-3">
    <div className="flex flex-wrap items-center gap-2">
      <strong>{name}</strong>
      {!active && <Status>Inativo</Status>}
    </div>
    {!!detail && <p className={muted}>{detail}</p>}
    {edit && <details className="mt-2 rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-medium">Editar cadastro</summary>
      <div className="mt-3 grid gap-3">{children}<Archive kind={kind} id={id} active={active}/></div>
    </details>}
  </li>;
}

export function AestheticsCatalog({ catalog, edit }: { catalog:Catalog;edit:boolean }) {
  const procedures = catalog.procedures.filter(item=>item.active);
  return <div className={grid}>
    <Section title="Profissionais">
      {edit && <Operation op="saveProfessional" label="Cadastrar profissional">
        <Field label="Nome do profissional"><input className={field} name="name" required maxLength={100}/></Field>
        <Field label="Especialidade"><input className={field} name="specialty" maxLength={200}/></Field>
      </Operation>}
      {catalog.professionals.length ? <ul className="divide-y">
        {catalog.professionals.map(item=><Edit key={item.id} id={item.id} kind="professional" edit={edit} name={item.name} active={item.active}
          detail={item.specialty}>
          <Operation op="saveProfessional" id={item.id} label="Salvar profissional">
            <Field label="Nome do profissional"><input className={field} name="name" required maxLength={100} defaultValue={item.name}/></Field>
            <Field label="Especialidade"><input className={field} name="specialty" maxLength={200} defaultValue={item.specialty}/></Field>
          </Operation>
        </Edit>)}
      </ul> : <p className={muted}>Nenhum profissional cadastrado.</p>}
    </Section>
    <Section title="Procedimentos">
      {edit && <Operation op="saveProcedure" label="Cadastrar procedimento">
        <Field label="Nome do procedimento"><input className={field} name="name" required maxLength={100}/></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Duração em minutos"><input className={field} name="duration" type="number" min={10} max={240} defaultValue={30} required/></Field>
          <Price/>
        </div>
        <Field label="Sala ou equipamento"><input className={field} name="room" maxLength={200}/></Field>
      </Operation>}
      {catalog.procedures.length ? <ul className="divide-y">
        {catalog.procedures.map(item=><Edit key={item.id} id={item.id} kind="procedure" edit={edit} name={item.name} active={item.active}
          detail={[item.duration+" min",money.format(item.price/100),item.room].filter(Boolean).join(" · ")}>
          <Operation op="saveProcedure" id={item.id} label="Salvar procedimento">
            <Field label="Nome do procedimento"><input className={field} name="name" required maxLength={100} defaultValue={item.name}/></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Duração em minutos"><input className={field} name="duration" type="number" min={10} max={240} defaultValue={item.duration} required/></Field>
              <Price initial={item.price}/>
            </div>
            <Field label="Sala ou equipamento"><input className={field} name="room" maxLength={200} defaultValue={item.room}/></Field>
          </Operation>
        </Edit>)}
      </ul> : <p className={muted}>Nenhum procedimento cadastrado.</p>}
    </Section>
    <Section title="Modelos de pacote">
      {edit && (procedures.length ? <Operation op="saveOffer" label="Cadastrar modelo">
        <Field label="Nome do modelo"><input className={field} name="name" required maxLength={100}/></Field>
        <Field label="Procedimento"><select className={field} name="procedureId" required>
          <option value="">Selecione</option>{procedures.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Sessões"><input className={field} name="sessions" type="number" min={1} max={100} defaultValue={5} required/></Field>
          <Field label="Validade em dias"><input className={field} name="validity" type="number" min={1} max={730} defaultValue={90} required/></Field>
          <Price/>
        </div>
      </Operation> : <p className={muted}>Cadastre um procedimento ativo para configurar um modelo de pacote.</p>)}
      {catalog.offers.length ? <ul className="divide-y">
        {catalog.offers.map(item=><Edit key={item.id} id={item.id} kind="offer" edit={edit} name={item.name} active={item.active}
          detail={item.procedure+" · "+item.sessions+" sessões · "+money.format(item.price/100)+" · "+item.validity+" dias"+(item.procedureActive ? "" : " · Procedimento inativo")}>
          <Operation op="saveOffer" id={item.id} label="Salvar modelo">
            <Field label="Nome do modelo"><input className={field} name="name" required maxLength={100} defaultValue={item.name}/></Field>
            <Field label="Procedimento"><select className={field} name="procedureId" defaultValue={item.procedureActive ? item.procedureId : ""} required>
              <option value="">Selecione</option>{procedures.map(procedure=><option key={procedure.id} value={procedure.id}>{procedure.name}</option>)}
            </select></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Sessões"><input className={field} name="sessions" type="number" min={1} max={100} defaultValue={item.sessions} required/></Field>
              <Field label="Validade em dias"><input className={field} name="validity" type="number" min={1} max={730} defaultValue={item.validity} required/></Field>
              <Price initial={item.price}/>
            </div>
          </Operation>
        </Edit>)}
      </ul> : <p className={muted}>Nenhum modelo de pacote cadastrado.</p>}
    </Section>
  </div>;
}
