import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BusinessSection } from "@/components/ui/business-workspace";
import { ActionForm } from "@/components/automation/action-form";
import { verticalCatalog } from "@/lib/verticals";
import { manageSchedule } from "@/server/vertical-scheduling/actions";
import type { scheduleCatalog, ScheduleModule } from "@/server/vertical-scheduling/service";
import { shifts, weekdays } from "./filters";
import { empty, money, muted, ScheduleLabel, scheduleInputClass as input, SearchField, textLink, twoColumns } from "./fields";

type Catalog = Awaited<ReturnType<typeof scheduleCatalog>>;
type Professional = Catalog["professionals"][number];
type Service = Catalog["services"][number];

function ProfessionalFields({item}:{item?:Professional}) {
  return <>
    <input type="hidden" name="op" value="professional"/>
    {item && <input type="hidden" name="id" value={item.id}/>}
    <ScheduleLabel title="Nome do profissional"><input name="name" className={input} required maxLength={160} defaultValue={item?.name}/></ScheduleLabel>
    <div className="grid gap-3 sm:grid-cols-2">
      <ScheduleLabel title="Especialidade"><input name="specialization" maxLength={150} className={input} defaultValue={item?.specialization}/></ScheduleLabel>
      <ScheduleLabel title="Unidade ou sala"><input name="location" className={input} maxLength={150} defaultValue={item?.location}/></ScheduleLabel>
      <ScheduleLabel title="Abre às"><input name="opens" className={input} type="time" defaultValue={item?.opens.slice(0,5)??"09:00"} required/></ScheduleLabel>
      <ScheduleLabel title="Fecha às"><input name="closes" className={input} type="time" defaultValue={item?.closes.slice(0,5)??"18:00"} required/></ScheduleLabel>
    </div>
    <fieldset>
      <legend className="text-sm font-medium">Dias de trabalho</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {weekdays.map((label,index)=><label key={label} className="flex items-center gap-1 py-1 text-sm">
          <input type="checkbox" name="weekday" value={index+1} defaultChecked={item?item.weekdays.includes(index+1):index<6}/>{label}
        </label>)}
      </div>
    </fieldset>
  </>;
}

function ServiceFields({item,clinic}:{item?:Service;clinic:boolean}) {
  return <>
    <input type="hidden" name="op" value="service"/>
    {item && <input type="hidden" name="id" value={item.id}/>}
    <ScheduleLabel title={clinic?"Nome da consulta":"Nome do serviço"}>
      <input name="name" className={input} required maxLength={160} defaultValue={item?.name}/>
    </ScheduleLabel>
    <div className="grid gap-3 sm:grid-cols-2">
      <ScheduleLabel title="Duração em minutos"><input name="duration" className={input} type="number" min={5} max={480} defaultValue={item?.duration??30} required/></ScheduleLabel>
      <ScheduleLabel title="Valor (R$)"><input name="price" className={input} inputMode="decimal" placeholder="0,00"
        defaultValue={item?(item.price/100).toFixed(2).replace(".",","):""} required/></ScheduleLabel>
    </div>
  </>;
}

export function ScheduleCatalog({catalog,module,editable,search,activeOnly}:{activeOnly:boolean;catalog:Catalog;module:ScheduleModule;editable:boolean;search:string}) {
  const action = manageSchedule.bind(null,module);
  const path = verticalCatalog[module].path;
  const clinic = module==="clinic";
  const groups = [
    {id:"professional",title:clinic?"Profissionais":"Barbeiros",label:"Cadastrar profissional",items:catalog.professionals},
    {id:"service",title:clinic?"Tipos de consulta":"Serviços",label:clinic?"Cadastrar tipo de consulta":"Cadastrar serviço",items:catalog.services},
  ] as const;
  return <>
    <form key={JSON.stringify([search,activeOnly])} className="flex flex-wrap items-end gap-2 [&>label]:max-w-lg [&>label]:flex-[1_1_14rem]" action={path}>
      <input type="hidden" name="guia" value="cadastros"/>
      <ScheduleLabel title="Pesquisar cadastros"><SearchField value={search} placeholder="Nome, especialidade ou unidade"/></ScheduleLabel>
      <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" value="1" name="ativos" defaultChecked={activeOnly}/>Somente ativos</label>
      <Button variant="outline">Buscar</Button>
      {(search || activeOnly) && <Link href={path+"?guia=cadastros"} className={textLink}>Limpar filtros</Link>}
    </form>
    <div className={twoColumns}>
      {groups.map(group=>{
        const filtered = group.items.filter(item=>(!activeOnly||item.active) && [item.name,...("location" in item?[item.specialization,item.location]:[])].some(value=>
          value.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))));
        return <BusinessSection key={group.id} id={group.id==="professional"?"profissionais":"servicos"} title={group.title} actions={<span className={muted}>{filtered.length} de {group.items.length}</span>}>
          {editable && <details open={!group.items.length} className="rounded-xl border bg-subtle p-3">
            <summary className="cursor-pointer text-sm font-semibold text-brand-text">{group.label}</summary>
            <div className="mt-3"><ActionForm action={action} label={group.label}>
              {group.id==="professional"?<ProfessionalFields/>:<ServiceFields clinic={clinic}/>}
            </ActionForm></div>
          </details>}
          {filtered.length ? <ul className="divide-y">{filtered.map(item=><li key={item.id} className="grid gap-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{item.name}</strong><span className={item.active?"text-xs font-semibold text-brand-text":muted}>{item.active?"Ativo":"Inativo"}</span>
            </div>
            {"location" in item ? <div className={muted}>
              <p>{[item.specialization,item.location].filter(Boolean).join(" · ")}</p>
              <p>{shifts(item.weekdays)} · {item.opens.slice(0,5)} às {item.closes.slice(0,5)}</p>
            </div> : <p className={muted}>{item.duration} min · {money.format(item.price/100)}</p>}
            {editable && <details>
              <summary className="cursor-pointer text-sm font-medium text-brand-text">Editar cadastro</summary>
              <div className="mt-3 grid gap-3 rounded-xl border p-3">
                <ActionForm action={action} label="Salvar alterações">
                  {"location" in item?<ProfessionalFields item={item}/>:<ServiceFields clinic={clinic} item={item}/>}
                  <p className={muted}>Os horários e valores já agendados serão mantidos.</p>
                </ActionForm>
                <ActionForm action={action} label={item.active?"Desativar":"Reativar"} secondary>
                  <input type="hidden" name="op" value="active"/>
                  <input type="hidden" name="kind" value={group.id}/>
                  <input type="hidden" name="id" value={item.id}/>
                  <input type="hidden" name="active" value={String(!item.active)}/>
                </ActionForm>
              </div>
            </details>}
          </li>)}</ul> : <p className={empty}>{search?"Nenhum resultado para a busca.":activeOnly?"Nenhum cadastro ativo nesta seção.":"Sem cadastros nesta seção."}</p>}
        </BusinessSection>;
      })}
    </div>
  </>;
}
