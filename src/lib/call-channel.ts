import { supabase } from '@/lib/supabase'

export async function dropCallChannel(id: string | number) {
  const topic = `call-${id}`
  const matches = supabase.getChannels().filter(channel => channel.topic === topic || channel.topic === `realtime:${topic}`)
  for (const channel of matches) await supabase.removeChannel(channel)
}
