-- Préférences de création communes à l'éditeur privé et au serveur MCP.
-- Les instructions propres aux présentations sont dans presentations.settings->'creationInstructions'.
CREATE TABLE IF NOT EXISTS public.slide_creation_instructions (
 id smallint PRIMARY KEY CHECK(id=1),
 instructions text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT max_creation_instructions CHECK (char_length(instructions)<=12000)
);
INSERT INTO public.slide_creation_instructions(id,instructions) VALUES(1,'')
ON CONFLICT(id) DO NOTHING;
