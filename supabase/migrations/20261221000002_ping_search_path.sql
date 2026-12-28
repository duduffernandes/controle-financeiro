-- Corrige aviso do verificador de segurança do Supabase (search_path fixo).
alter function financas.ping() set search_path = '';
