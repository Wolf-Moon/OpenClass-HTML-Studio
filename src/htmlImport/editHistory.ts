/** Immutable snapshots retain asset strings by reference, rather than copying media per step. */
export class EditHistory<T> {
  past:T[]=[]; future:T[]=[]; current:T; group='';
  constructor(initial:T, readonly limit=100){this.current=initial;}
  record(next:T, group:string){
    if(group!==this.group || !this.past.length){this.past.push(this.current);if(this.past.length>this.limit)this.past.shift();}
    this.current=next;this.group=group;this.future=[];
  }
  undo(){if(!this.past.length)return;this.future.push(this.current);this.current=this.past.pop()!;this.group='';return this.current;}
  redo(){if(!this.future.length)return;this.past.push(this.current);this.current=this.future.pop()!;this.group='';return this.current;}
}
