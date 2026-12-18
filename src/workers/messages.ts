export type Request =
  | { warm: string[] }
  | { id:number, url:string, header:boolean }
  | { id:number, cancel:true }
export type Reply =
  | { id:number, data:unknown }
  | { id:number, error:string }
