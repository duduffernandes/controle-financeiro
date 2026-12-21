-- Corrige aviso do verificador de segurança do Supabase (search_path fixo).
alter function public.ping() set search_path = '';
