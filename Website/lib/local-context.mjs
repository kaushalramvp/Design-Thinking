export let env={};
export function configureLocalContext(database,email={}){env={DB:database,...email};}
